from dash import dcc, html

from h1b_explorer.data.repository import Repository
from h1b_explorer.visualization.palette import css_variables

GRAPH_CONFIG = {"displayModeBar": False, "responsive": True}


def field(label, control, class_name=""):
    return html.Div([html.Label(label, htmlFor=control.id), control],
                    className=f"filter-field {class_name}")


def chart_panel(title: str, subtitle: str, graph_id: str, caption: str):
    heights = {"employer-chart": 390, "wage-chart": 320, "level-chart": 245}
    controls = [dcc.RadioItems(id="wage-range", value="focus", inline=True,
                options=[{"label": "Focused wage range", "value": "focus"},
                         {"label": "Full range with extremes", "value": "full"}],
                className="wage-range-control")] if graph_id == "wage-chart" else []
    if graph_id == "level-chart":
        controls = [dcc.RadioItems(id="level-basis", value="all", inline=True,
                    options=[{"label": "All cases · retain N/A", "value": "all"},
                             {"label": "Known levels only", "value": "known"}], className="wage-range-control")]
    legend = [html.Div([
        html.Span("Share of cases", className="level-legend-title"),
        html.Div([html.Div(className="level-gradient"),
                  html.Div([html.Span("0%"), html.Span("50%"), html.Span("100%")],
                           className="level-legend-labels")]),
        html.Span("N/A = missing/unrecognized · neutral gray", className="unknown-key"),
    ], className="level-color-legend", **{"aria-label": "Sequential white-to-purple share scale; N/A is gray and is not a wage level."})] if graph_id == "level-chart" else []
    return html.Section([
        html.Div([html.H2(title), html.Span(subtitle, className="panel-subtitle")],
                 className="panel-heading"),
        *controls,
        *legend,
        dcc.Graph(id=graph_id, config=GRAPH_CONFIG, responsive=True,
                  style={"height": f"{heights[graph_id]}px"}),
        html.Div([
            html.Label("Highlight", htmlFor=f"{graph_id}-focus"),
            html.Select(id=f"{graph_id}-focus", **{"aria-label": f"Highlight in {title}"}),
            html.Button("Clear", id=f"{graph_id}-clear", type="button"),
        ], className="plot-detail-tools"),
        html.Div([
            html.Div([html.Span("Details"),
                      html.Button("×", id=f"{graph_id}-close", type="button",
                                  **{"aria-label": f"Close {title} details"})],
                     className="plot-popup-heading"),
            html.Div(id=f"{graph_id}-detail", className="plot-detail-content", role="status"),
        ], id=f"{graph_id}-popup", className="plot-detail-popup", hidden=True,
            role="dialog", **{"aria-label": f"{title} details"}),
        html.P(caption, className="chart-caption"),
        html.Div(id="level-quality", className="quality-note", role="status") if graph_id == "level-chart" else None,
    ], className="panel chart-panel")


def city_scatter():
    return html.Section([
        html.Div([
            html.H2("Filings vs. reported pay"),
            html.Label(["Minimum cases", dcc.Dropdown(id="scatter-min", value=100,
                        options=[{"label": str(n), "value": n} for n in (1, 10, 50, 100, 500)],
                        clearable=False, searchable=False)], className="scatter-min"),
        ], className="panel-heading"),
        html.P(id="scatter-note", className="subnote"),
        dcc.Graph(id="city-scatter", config=GRAPH_CONFIG, responsive=True, style={"height": "315px"}),
        html.P("Select a dot to add or remove a city. Dotted lines show the medians across eligible cities.",
               className="chart-caption"),
    ], className="scatter-panel")


def employer_analysis():
    return [
        chart_panel("Top employers by filings", "Up to 10 legal names", "employer-chart",
                    "The ranking combines the selected cities. Select a bar to see the full employer name and filter its filings."),
        html.Section([
            html.Div([html.H2("How concentrated are filings?")], className="panel-heading"),
            dcc.RadioItems(id="concentration-basis", value="share", inline=True,
                           options=[{"label": "Share", "value": "share"}, {"label": "Cases", "value": "count"}],
                           className="wage-range-control"),
            dcc.Graph(id="concentration-chart", config=GRAPH_CONFIG, responsive=True, style={"height": "240px"}),
            html.Div(id="concentration-note", className="concentration-note"),
            html.P("Each city has its own ranking. Related legal names count separately, so these shares "
                   "do not measure parent company groups.", className="chart-caption entity-scope-note"),
        ], className="concentration-panel"),
    ]


def comparison_workspace():
    # Every graph stays mounted so one ordered selection drives even the hidden views.
    views = [
        ("cities", "Cities", [city_scatter()]),
        ("employers", "Employers", employer_analysis()),
        ("pay", "Pay", [chart_panel(
            "Reported annual pay", "USD per year", "wage-chart",
            "Boxes show the middle 50% of reported lower bounds. Full range includes extreme values. "
            "Each group shows up to 200 outlier dots.")]),
        ("levels", "Wage levels", [chart_panel(
            "LCA wage levels", "Share of filings", "level-chart",
            "N/A marks missing or unrecognized levels. The LCA data do not show the wage level used for lottery registration.")]),
    ]
    tabs, panels = [], []
    for i, (name, label, children) in enumerate(views):
        tab_id, panel_id = f"tab-{name}", f"view-{name}"
        tabs.append(html.Button(label, id=tab_id, type="button", role="tab", tabIndex=0 if i == 0 else -1,
                                **{"aria-selected": "true" if i == 0 else "false", "aria-controls": panel_id}))
        panels.append(html.Div(children, id=panel_id, role="tabpanel", hidden=i != 0,
                               **{"aria-labelledby": tab_id}))
    return html.Section([
        html.Div([
            html.Div(tabs, className="analysis-tabs", role="tablist", **{"aria-label": "Compare cities, employers and pay"}),
            html.Div(id="comparison-label", className="comparison-label", role="status"),
            *panels,
        ], className="panel analysis-panel"),
        html.Section([
            html.Div([html.H2(id="city-summary-title"),
                      html.Button("Clear cities", id="clear-cities", n_clicks=0,
                                  disabled=True, type="button")], className="panel-heading"),
            html.Div(id="city-detail", className="city-detail"),
        ], className="panel city-summary"),
    ], id="comparison-workspace", className="comparison-panels", **{"aria-label": "Linked analysis"})


def advanced_analysis():
    return html.Details([
        html.Summary([
            html.Strong("Advanced analysis"),
            html.Span("Wage range sensitivity", className="analysis-topic"),
            html.Span(id="sensitivity-title"),
        ]),
        html.Div([
            html.P("Compare all filings with those reporting both endpoints. For that same subset, "
                   "compare the medians of the lower bound, midpoint and upper bound.", className="chart-caption"),
            dcc.Graph(id="sensitivity-chart", config=GRAPH_CONFIG, responsive=True, style={"height": "260px"}),
            html.Div(id="sensitivity-note", className="range-details", role="status"),
            html.P("Coverage is the share of filings with both endpoints. A small subset may differ from the full sample. "
                   "Each midpoint uses one filing’s range. Actual compensation is unknown.", className="chart-caption"),
        ], className="sensitivity-body"),
    ], id="advanced-analysis", className="panel sensitivity-panel")


def build_layout(repository: Repository, default_dataset: str):
    if not repository.snapshots:
        return html.Main([
            html.H1("H-1B Software Filings and Wages in 3D"),
            html.P("No processed dataset was found. Prepare a snapshot before starting the explorer."),
            html.Pre("h1b-explorer download\nh1b-explorer prepare"),
        ], className="empty-start")
    datasets = [{"label": s.manifest["label"], "value": key}
                for key, s in repository.snapshots.items()]
    dataset = default_dataset if default_dataset in repository.snapshots else datasets[0]["value"]
    return html.Main([
        dcc.Store(id="selection", data=[]), dcc.Store(id="map-click"),
        dcc.Store(id="city-catalog", data=[]), dcc.Store(id="rank-pick"),
        dcc.Store(id="view-ready", data=None), dcc.Store(id="view-command"),
        dcc.Store(id="map-data"), html.Div(id="map-sink", hidden=True),
        html.Nav([
            html.A([html.Span([html.I(), html.I(), html.I()], className="brand-mark",
                              **{"aria-hidden": "true"}),
                    html.Span([html.Strong("H-1B Atlas"), html.Small("SOFTWARE FILINGS · UNITED STATES")])],
                   href="#", className="brand"),
            html.H1("Software developer filings & reported pay"),
            html.Div([html.Span("U.S. Department of Labor · "), html.Span(id="period-label"),
                      html.A("About the data", href="#methodology")], className="header-source"),
        ], className="top-nav", **{"aria-label": "Main navigation"}),
        html.Div([
        html.Details([
            html.Summary([html.Span("Filter data", className="filter-summary-title"),
                          html.Span("Employer & annual pay", className="filter-summary-hint")]),
            html.Section([
            field("Disclosure snapshot", dcc.Dropdown(id="dataset", options=datasets,
                  value=dataset, clearable=False)),
            field("Employer · snapshot totals", dcc.Dropdown(id="employer", placeholder="All employers",
                  searchable=True, options=[], value=None)),
            html.Div([html.Label("Annual pay lower bound (USD)"), html.Div([
                html.Label("Minimum annual pay", htmlFor="wage-min", className="sr-only"),
                dcc.Input(id="wage-min", type="number", min=0, placeholder="Min", debounce=True),
                html.Span("to"),
                html.Label("Maximum annual pay", htmlFor="wage-max", className="sr-only"),
                dcc.Input(id="wage-max", type="number", min=0, placeholder="Max", debounce=True),
            ], className="wage-inputs")], className="filter-field"),

            ], className="filter-bar", **{"aria-label": "Explorer filters"}),
        ], id="explorer-filters", className="filter-drawer"),
        html.Div([
            html.Span("All employers · Any annual pay", id="active-filter-summary"),
            html.Button("Clear employer", id="clear-employer", n_clicks=0, hidden=True, type="button"),
            html.Button("Clear pay range", id="clear-pay", n_clicks=0, hidden=True, type="button"),
            html.Button("Reset", id="reset", n_clicks=0, className="reset-button"),
        ], className="active-filters", **{"aria-label": "Active data filters"}),
        ], className="filter-strip"),
        html.Div(id="query-error", className="query-error", role="alert"),
        html.Div([
            html.Strong("Compare"),
            html.Div([
                html.Button("NYC vs Seattle", id="demo-cities", n_clicks=0, type="button", disabled=True),
                html.Button("Google · NYC vs Seattle", id="demo-google", n_clicks=0, type="button", disabled=True),
                html.Button("Four-city comparison", id="demo-national", n_clicks=0, type="button", disabled=True),
                html.Button("Seattle vs Bellevue", id="demo-nearby", n_clicks=0, type="button", disabled=True),
                html.Span("3D regions", className="demo-label"),
                html.Button("Bay Area", id="demo-bay", n_clicks=0, type="button", disabled=True),
                html.Button("Greater Seattle", id="demo-sound", n_clicks=0, type="button", disabled=True),
                html.Button("New York area", id="demo-east", n_clicks=0, type="button", disabled=True),
            ], className="example-actions"),
        ], className="exploration-guide"),
        dcc.Loading(type="circle", delay_show=350, children=[
            html.Div([html.Strong("National totals"), html.Section(id="metrics", className="metrics",
                     **{"aria-label": "National totals under current employer and pay filters"})],
                     className="national-strip"),
            html.Div(id="view-insights", className="lead-insight", role="status"),
            html.Div(id="selection-message", className="selection-message", role="status"),
            html.Div([
                html.Section([
                    html.Div([html.H2("Where are employers filing?"),
                              html.Div(id="coverage-note", className="coverage-note", role="status")],
                             className="panel-heading map-heading"),
                    html.Details([
                        html.Summary("Discover cities · rankings"),
                        html.Div([
                            field("Rank by", dcc.Dropdown(id="city-rank-order", value="cases", clearable=False,
                                  options=[{"label": "Filing count", "value": "cases"},
                                           {"label": "Median annual pay", "value": "pay"}])),
                            field("Minimum cases", dcc.Dropdown(id="city-rank-min", value=10, clearable=False,
                                  options=[{"label": str(n), "value": n} for n in (1, 10, 50, 100)])),
                        ], className="city-ranking-controls"),
                        html.Div(id="city-ranking-results", className="city-ranking-results"),
                        html.P("Pay is a disclosed lower bound, without cost-of-living or employer-mix adjustment. n < 10 is a small sample.",
                               className="ranking-note"),
                    ], className="city-discovery"),

                    html.Details([
                        html.Summary("Map settings"),
                    html.Div([
                        field("View", dcc.Dropdown(id="camera", value="us", clearable=False,
                              options=[{"label": label, "value": key} for key, label in [
                                  ("us", "Continental U.S."), ("flat", "Continental U.S. · 2D"),
                                  ("west", "West Coast"), ("east", "Northeast"),
                                  ("alaska", "Alaska"), ("hawaii", "Hawaii"), ("territories", "Puerto Rico")]])),
                        html.Div([html.Label("3D column height · linear scale"), dcc.Slider(id="height-scale", min=.3,
                                 max=3, step=.1, value=1, marks={.3: "0.3×", 1: "1×", 2: "2×", 3: "3×"},
                                 tooltip={"placement": "bottom"})], className="height-field"),
                        html.Div([html.Label("Opacity"), dcc.Slider(id="map-opacity", min=.3,
                                 max=1, step=.1, value=1, marks={.3: "30%", 1: "100%"})],
                                 className="opacity-field"),
                    ], className="map-controls"),
                    html.Div(id="map-navigation", className="map-navigation", role="group",
                             **{"aria-label": "3D map rotation and tilt controls"}),
                    html.Div(id="map-basemap-controls", className="basemap-controls",
                             **{"data-style-url": repository.settings.map_style_url}),
                    ], id="map-settings", className="map-settings"),
                    html.Div([
                        html.Div([
                            html.Div(id="map-overlay-controls", className="map-overlay-controls",
                                     role="group", **{"aria-label": "Map toolbar"}),
                            html.Div([
                                html.Div([html.Strong("Median annual pay · lower bound"),
                                          html.Div(className="salary-gradient"),
                                          html.Div(id="color-labels", className="color-labels")]),
                                html.Div(id="count-key", className="count-key"),
                            ], className="map-legend"),
                        ], className="map-toolbar"),
                        html.Div([
                            html.Aside(id="city-browser-host", className="city-browser-host"),
                            html.Div(id="city-map", className="city-map", role="region",
                                     **{"aria-label": "Interactive US city map. Drag to move; choose 3D for rotation; use plus and minus to zoom."}),
                        ], className="map-browse-body"),
                        html.Div(id="map-inspector", className="map-inspector", role="status"),
                    ], id="map-stage", className="map-stage"),
                    html.P("State and city marks use mapped cases. Comparisons retain unlocated filings. "
                           "Points represent places, not worksites. Colors saturate at the 5th and 95th percentiles "
                           "of baseline city medians.", className="map-detail-note"),
                ], id="explorer", className="panel map-panel"),
                comparison_workspace(),
            ], className="workspace"),
            advanced_analysis(),
        ]),
        html.Section([
            html.Div([html.H2("Read the filings in context"),
                      html.P("LCA cases describe historical employer filings. They are not visa approvals, individual workers, or current vacancies. Reported pay is the annual wage lower bound at the first worksite, excluding any unreported bonus or equity.")]),
            html.Details([html.Summary("Sources, cohort definition & data quality"),
                          html.Div(id="methodology-content")], id="methodology"),
        ], className="methodology-section"),
        html.Footer([html.Span("H-1B Software Filings & Reported Wages"),
                     html.Span("Information Visualization · NYU Tandon")]),
    ], className="app-shell", style=css_variables())
