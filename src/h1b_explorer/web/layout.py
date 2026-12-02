from dash import dcc, html

from h1b_explorer.data.repository import Repository
from h1b_explorer.visualization.palette import css_variables

GRAPH_CONFIG = {"displayModeBar": False, "responsive": True}


def field(label, control, class_name=""):
    return html.Div([html.Label(label, htmlFor=control.id), control],
                    className=f"filter-field {class_name}")


def chart_panel(title: str, subtitle: str, graph_id: str, caption: str):
    heights = {"employer-chart": 310, "wage-chart": 280, "level-chart": 185}
    controls = [dcc.RadioItems(id="wage-range", value="focus", inline=True,
                options=[{"label": "Focused wage range", "value": "focus"},
                         {"label": "Full range with extremes", "value": "full"}],
                className="wage-range-control")] if graph_id == "wage-chart" else []
    legend = [html.Div([
        html.Span("Share of cases", className="level-legend-title"),
        html.Div([html.Div(className="level-gradient"),
                  html.Div([html.Span("0%"), html.Span("50%"), html.Span("100%")],
                           className="level-legend-labels")]),
    ], className="level-color-legend", **{"aria-label": "Color scale: dark blue at 0%, teal in the middle, gold at 100%."})] if graph_id == "level-chart" else []
    return html.Section([
        html.Div([html.H3(title), html.Span(subtitle, className="panel-subtitle")],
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
    ], className="panel chart-panel")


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
        dcc.Store(id="map-data"), html.Div(id="map-sink", hidden=True),
        html.Nav([
            html.A([html.Span([html.I(), html.I(), html.I()], className="brand-mark",
                              **{"aria-hidden": "true"}),
                    html.Span([html.Strong("H-1B Atlas"), html.Small("SOFTWARE FILINGS · UNITED STATES")])],
                   href="#", className="brand"),
            html.Div([html.A("Explorer", href="#explorer", className="nav-active"),
                      html.A("About the data", href="#methodology")], className="nav-links"),
        ], className="top-nav", **{"aria-label": "Main navigation"}),
        html.Header([
            html.Div([
                html.P("A NEW PERSPECTIVE ON PUBLIC LCA DATA", className="eyebrow"),
                html.H1(["H-1B Software Filings", html.Br(), html.Span("and Wages in 3D")]),
                html.P("Explore filing concentration, compare city pay, and see which employers file most.",
                       className="intro"),
            ]),
            html.Div([html.Span("THE DATA BEHIND THE VIEW", className="source-eyebrow"),
                      html.Span("U.S. Department of Labor", className="source-name"),
                      html.P(id="period-label"),
                      html.A("Data & methodology", href="#methodology")], className="header-source"),
        ], className="page-header"),
        html.Details([
            html.Summary([html.Span("Filter data", className="filter-summary-title"),
                          html.Span("Employer & annual pay", className="filter-summary-hint")]),
            html.Section([
            field("Disclosure snapshot", dcc.Dropdown(id="dataset", options=datasets,
                  value=dataset, clearable=False)),
            field("Employer", dcc.Dropdown(id="employer", placeholder="All employers",
                  searchable=True, options=[], value=None)),
            html.Div([html.Label("Annual pay lower bound (USD)"), html.Div([
                html.Label("Minimum annual pay", htmlFor="wage-min", className="sr-only"),
                dcc.Input(id="wage-min", type="number", min=0, placeholder="Min", debounce=True),
                html.Span("to"),
                html.Label("Maximum annual pay", htmlFor="wage-max", className="sr-only"),
                dcc.Input(id="wage-max", type="number", min=0, placeholder="Max", debounce=True),
            ], className="wage-inputs")], className="filter-field"),
            html.Button("Reset", id="reset", n_clicks=0, className="reset-button"),
            ], className="filter-bar", **{"aria-label": "Explorer filters"}),
        ], id="explorer-filters", className="filter-drawer"),
        html.Div(id="query-error", className="query-error", role="alert"),
        dcc.Loading(type="circle", delay_show=350, children=[
            html.Section(id="metrics", className="metrics", **{"aria-label": "Current filter totals"}),
            html.Div([
                html.Section([
                    html.Div([html.Div([html.P("GEOGRAPHIC EXPLORER", className="section-kicker"),
                                        html.H2("Where are employers filing?"),
                                        html.P("Height shows cases. Color shows median reported annual pay.")]),
                              html.Span("Interactive 3D map", className="map-badge")],
                             className="panel-heading map-heading"),
                    html.Div([
                        html.Div([html.Strong("Compare cities"), html.Div([
                            html.Button("Show both", id="view-city-pair", n_clicks=0,
                                        disabled=True, type="button"),
                            html.Button("Clear both", id="clear-cities", n_clicks=0,
                                        disabled=True, type="button"),
                        ], className="city-comparison-actions")], className="city-comparison-heading"),
                        html.P("Search City A, then City B. The map and charts compare them automatically.",
                               className="city-comparison-hint"),
                        html.Div([
                            html.Div([
                                html.Label([html.Span("A", className="city-slot-badge", **{"aria-hidden": "true"}), "City A"], htmlFor="city-a"),
                                dcc.Dropdown(id="city-a", options=[], value=None,
                                             searchable=True, clearable=True,
                                             placeholder="Search first city"),
                                html.Button("Zoom to City A", id="street-city-a", n_clicks=0,
                                            disabled=True, type="button"),
                            ], className="city-comparison-slot city-slot-a"),
                            html.Div([
                                html.Label([html.Span("B", className="city-slot-badge", **{"aria-hidden": "true"}), "City B"], htmlFor="city-b"),
                                dcc.Dropdown(id="city-b", options=[], value=None,
                                             searchable=True, clearable=True, disabled=True,
                                             placeholder="Choose City A first"),
                                html.Button("Zoom to City B", id="street-city-b", n_clicks=0,
                                            disabled=True, type="button"),
                            ], className="city-comparison-slot city-slot-b"),
                        ], className="city-comparison-inputs"),
                        html.Div(id="selection-message", className="selection-message", role="status"),
                    ], id="map-city-shortcuts", className="map-city-shortcuts"),
                    html.Details([
                        html.Summary("Map settings"),
                    html.Div([
                        field("View", dcc.Dropdown(id="camera", value="us", clearable=False,
                              options=[{"label": label, "value": key} for key, label in [
                                  ("us", "Continental U.S. · 3D"), ("flat", "Continental U.S. · top down"),
                                  ("west", "West Coast"), ("east", "Northeast"),
                                  ("alaska", "Alaska"), ("hawaii", "Hawaii"), ("territories", "Puerto Rico")]])),
                        html.Div([html.Label("Column height · linear scale"), dcc.Slider(id="height-scale", min=.3,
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
                        html.Div(id="map-overlay-controls", className="map-overlay-controls",
                                 role="group", **{"aria-label": "Map toolbar"}),
                        html.Div(id="city-map", className="city-map", role="region",
                                 **{"aria-label": "Interactive 3D US city map. Drag to move; Shift-drag to rotate; double-click to zoom in."}),
                        html.Div(id="map-inspector", className="map-inspector", role="status"),
                    ], id="map-stage", className="map-stage"),
                    html.P("Choose City A and City B above to compare, or click columns as a shortcut. Double-click to zoom; drag to move. Fullscreen expands the map panel. City points are representative locations, not exact worksite addresses.",
                           className="map-detail-note"),
                    html.Div([html.Div([html.Span("Median reported annual pay"),
                                       html.Div(className="salary-gradient"),
                                       html.Div(id="color-labels", className="color-labels")]),
                              html.P("Heights stay proportional to cases; display size adapts to zoom and stays fixed across data filters. Salary colors use the baseline 5th–95th percentiles. Hover shows exact values.")],
                             className="map-legend"),
                    html.Div(id="coverage-note", className="coverage-note"),
                    html.Div(id="city-detail", className="city-detail"),
                ], id="explorer", className="panel map-panel"),
                html.Div([
                    html.Div(id="comparison-label", className="comparison-label", role="status"),
                    chart_panel("Employers by filing volume", "Top 10 · unique cases", "employer-chart",
                                "Hover for details; click to keep the floating window and highlight. Other bars fade. The window avoids the selected bars."),
                    chart_panel("Reported annual pay", "Distribution · USD/year", "wage-chart",
                                "Boxes use all cases. Focus uses a shared whisker-based axis; full range includes extremes. Up to 200 outlier dots per group. Extreme reported values can reflect filing errors."),
                    chart_panel("LCA wage-level composition", "Share within each group", "level-chart",
                                "N/A includes unavailable or unrecognized levels and stays in the denominator. These are LCA wage levels."),
                ], className="comparison-panels"),
            ], className="workspace"),
            html.Section([
                html.Div([html.P("BEYOND THE MAP", className="section-kicker"),
                          html.H2("Read the current view"),
                          html.P("Findings from the current filters and comparison, with their scope shown.")],
                         className="insights-heading"),
                html.Div(id="view-insights", className="insight-grid", role="status"),
            ], className="insights-section"),
        ]),
        html.Section([
            html.Div([html.H2("Read the filings in context"),
                      html.P("LCA cases describe historical employer filings. They are not visa approvals, individual workers, or current vacancies. Reported pay is the annual wage lower bound at the first worksite, excluding any unreported bonus or equity.")]),
            html.Details([html.Summary("Sources, cohort definition & data quality"),
                          html.Div(id="methodology-content")], id="methodology"),
        ], className="methodology-section"),
        html.Footer([html.Span("H-1B Software Filings and Wages in 3D"),
                     html.Span("Information Visualization · NYU Tandon")]),
    ], className="app-shell", style=css_variables())
