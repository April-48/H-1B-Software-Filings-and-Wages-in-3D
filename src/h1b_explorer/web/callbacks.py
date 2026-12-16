import logging

from dash import Input, Output, State, ctx, html, no_update

from h1b_explorer.domain import Filters, toggle_city
from h1b_explorer.services import ExplorerService
from h1b_explorer.visualization.comparisons import (
    comparison_headline,
    concentration_figure,
    ordered,
    scatter_figure,
    sensitivity_headline,
)
from h1b_explorer.visualization.figures import (
    employer_ranking,
    wage_distribution,
    wage_levels,
    wage_sensitivity,
)
from h1b_explorer.visualization.insights import view_insights
from h1b_explorer.visualization.map import map_payload
from h1b_explorer.web.discovery import city_label, ranked_cities, ranking_table

logger = logging.getLogger(__name__)
DEMO_CITIES = ("NY|NEW YORK", "WA|SEATTLE")
DEMOS = {"demo-cities": DEMO_CITIES, "demo-google": DEMO_CITIES,
         "demo-national": (*DEMO_CITIES, "TX|AUSTIN", "CA|SAN FRANCISCO"),
         "demo-nearby": ("WA|SEATTLE", "WA|BELLEVUE"),
         "demo-bay": ("CA|SAN FRANCISCO", "CA|SUNNYVALE", "CA|MOUNTAIN VIEW", "CA|SAN JOSE"),
         "demo-sound": ("WA|SEATTLE", "WA|BELLEVUE", "WA|REDMOND"),
         "demo-east": ("NY|NEW YORK", "NJ|JERSEY CITY", "NJ|NEWARK")}
REGIONS = {"demo-bay", "demo-sound", "demo-east"}


def money(value):
    return f"${value:,.0f}" if value is not None else "—"


def metric(label, value, context):
    return html.Div([html.P(label, className="metric-label"),
                     html.Strong(value, className="metric-value"),
                     html.P(context, className="metric-context")], className="metric")


def method_notes(manifest):
    quality = manifest["quality"]
    return [
        html.P(f"{manifest['label']}: decisions from {manifest['period_start']} through {manifest['period_end']}. {manifest['grain']}."),
        html.P(manifest["cohort"] + ". " + manifest["wage_definition"] + "."),
        html.P([html.A("DOL disclosure data", href=manifest["source_url"], target="_blank"), " · ",
                html.A("Census Places Gazetteer", href=manifest["geography_url"], target="_blank")]),
        html.P("Quarter-specific files are combined and deduplicated to cover the cumulative fiscal period. Source coverage is verified during preparation."),
        html.Ul([html.Li([html.A(row["filename"], href=row["url"], target="_blank"),
                         f" · {row['rows']:,} rows · {row['decision_min'][:10]} to {row['decision_max'][:10]}"])
                 for row in manifest.get("sources", [])]),
        html.P(["Cities use Census representative points. San Francisco’s Census point falls offshore, so the map uses the ",
                html.A("GeoNames city location", href="https://www.geonames.org/5391959/san-francisco.html", target="_blank"),
                " for San Francisco, CA. This affects only marker placement."]),
        html.P("Listed NYC neighborhoods use reviewed aliases. Worksite counties can resolve some same-name places. Unresolved records stay in totals and are omitted from the map. Selected-city notes show unmapped cases. Small samples (n < 10) are flagged."),
        html.Table([html.Thead(html.Tr([html.Th("Filter"), html.Th("Removed"), html.Th("Remaining")])),
                    html.Tbody([html.Tr([html.Td(row["step"]), html.Td(f"{row['removed']:,}"),
                                        html.Td(f"{row['remaining']:,}")]) for row in quality["steps"]])]),
        html.P(f"Observed decision dates: {quality['decision_min']} to {quality['decision_max']}. Prepared {manifest['created_at'][:10]}."),
        html.P("LCA prevailing-wage levels are displayed as disclosed; no lottery probability is estimated. Employer names are standardized for capitalization and whitespace; legal entities are not merged into parent companies."),
    ]


def city_summary(catalog, selected):
    lookup = {r["city_id"]: r for r in catalog}
    keys = selected or list(lookup)[:5]
    if not keys:
        return html.P("No cities match the current filters.")
    maximum = max((lookup.get(key, {}).get("cases", 0) for key in keys), default=0) or 1
    items = []
    for index, key in enumerate(keys):
        row = lookup.get(key, {})
        n = row.get("cases", 0)
        mapped = row.get("located_cases", 0)
        name = row.get("city_label") or city_label(key)
        note = f"{mapped:,} mapped" if mapped < n else ""
        if 0 < n < 10:
            note += " · n < 10" if note else "n < 10"
        items.append(html.Button([
            html.Span([html.Strong(f"{chr(65+index)} · {name}" if selected else name),
                       html.Small(note) if note else None]),
            html.Span(f"{n:,}"), html.Span(money(row.get("median_wage"))),
            html.Span("×" if selected else "+", className="row-action"),
            html.I(style={"width": f"{100*n/maximum}%"}),
        ], type="button", className="city-rank-action summary-item", **{
            "aria-label": f"{'Remove' if selected else 'Add'} {name} · {n:,} cases · {money(row.get('median_wage'))} median",
            "aria-pressed": str(bool(selected)).lower(), "data-city-id": key}))
    return [html.Div([html.Span("City"), html.Span("Cases"), html.Span("Median pay")],
                     className="summary-labels"), *items]


def range_table(result):
    boxes = {r["scope"]: r for r in result["boxes"]}
    lookup = {r["scope"]: r for r in result["sensitivity"]}
    rows = []
    for scope in result["scopes"]:
        r = lookup.get(scope, {})
        n, total = r.get("paired", 0), r.get("total", 0)
        pct = n / total if total else 0
        coverage = f"{n:,} of {total:,} ({pct:.1%})" if total else "No cases"
        rows.append(html.Tr([
            html.Th(scope, scope="row"), html.Td(money(boxes.get(scope, {}).get("median"))),
            html.Td([html.Span(coverage), html.Div(html.I(style={"width": f"{100*pct}%"}),
                     className="coverage-track", **{"aria-hidden": "true"})]),
            *[html.Td(money(r.get(key))) for key in ("lower_median", "midpoint_median", "upper_median")],
        ]))
    return html.Table([
        html.Thead(html.Tr([html.Th(label, scope="col") for label in
            ("City / scope", "All · lower", "Complete ranges", "Paired · lower", "Paired · midpoint", "Paired · upper")])),
        html.Tbody(rows),
    ], **{"aria-label": "Wage medians and coverage of complete ranges"})


def partial_view(changes):
    """The main view callback has one output per component."""
    return tuple(changes.get(output["id"], no_update) for output in ctx.outputs_list)


def register_callbacks(app, service: ExplorerService):
    repository = service.repository

    @app.callback(Output("period-label", "children"),
                  Output("methodology-content", "children"),
                  *[Output(key, "disabled") for key in DEMOS],
                  Input("dataset", "value"), Input("view-ready", "data"))
    def dataset_metadata(dataset, ready_dataset):
        manifest = repository.snapshot(dataset).manifest
        available = {city["value"] for city in repository.options(dataset)["cities"]}
        ready = ready_dataset == dataset
        google_available = any(row["value"] == "GOOGLE LLC"
                               for row in repository.employers(dataset, "GOOGLE LLC", None))
        return (f"{manifest['label']} · {manifest['period_start']} – {manifest['period_end']}",
                method_notes(manifest),
                *[not ready or not set(cities).issubset(available) or (key == "demo-google" and not google_available)
                  for key, cities in DEMOS.items()])

    @app.callback(Output("city-ranking-results", "children"),
                  Input("city-catalog", "data"), Input("city-rank-order", "value"),
                  Input("city-rank-min", "value"), Input("selection", "data"))
    def city_rankings(catalog, order, minimum, selected):
        return ranking_table(ranked_cities(catalog, order, minimum), selected or [])

    @app.callback(Output("employer", "options"), Input("employer", "search_value"),
                  Input("dataset", "value"), Input("employer", "value"))
    def employer_options(search, dataset, selected):
        return repository.employers(dataset, search, selected)

    @app.callback(Output("selection", "data"), Output("selection-message", "children"),
                  Output("clear-cities", "disabled"), Output("view-command", "data"),
                  Input("map-click", "data"), Input("rank-pick", "data"), Input("city-scatter", "clickData"),
                  Input("clear-cities", "n_clicks"), Input("reset", "n_clicks"), Input("dataset", "value"),
                  *[Input(key, "n_clicks") for key in DEMOS],
                  State("selection", "data"), prevent_initial_call=True)
    def select_cities(click, rank_pick, scatter, _clear, _reset, dataset, *args):
        previous = args[-1] or []
        trigger = ctx.triggered_id
        command, message = None, ""
        if trigger in DEMOS:
            available = {city["value"] for city in repository.options(dataset)["cities"]}
            values = list(DEMOS[trigger]) if set(DEMOS[trigger]).issubset(available) else []
            if not values:
                message = "These cities are unavailable in this snapshot."
            command = dict(mode="3d" if trigger in REGIONS else "2d", cities=values,
                           event=f"{trigger}-{ctx.triggered[0]['value']}")
        elif trigger in ("clear-cities", "reset", "dataset") or (trigger == "map-click" and (click or {}).get("clear")):
            values = []
        else:
            if trigger == "city-scatter":
                points = (scatter or {}).get("points", [])
                custom = points[0].get("customdata", []) if points else []
                city = custom[0] if custom else None
            else:
                city = ((rank_pick if trigger == "rank-pick" else click) or {}).get("city_id")
            if not city:
                return (no_update,) * 4
            values, message = toggle_city(previous, city)
        return values, message, not values, command

    @app.callback(Output("employer", "value"), Output("wage-min", "value"),
                  Output("wage-max", "value"), Output("camera", "value"),
                  Output("height-scale", "value"), Output("map-opacity", "value"),
                  Output("wage-range", "value"),
                  Output("level-basis", "value"),
                  Output("scatter-min", "value"), Output("concentration-basis", "value"),
                  Input("reset", "n_clicks"), Input("dataset", "value"),
                  Input("clear-employer", "n_clicks"), Input("clear-pay", "n_clicks"),
                  *[Input(key, "n_clicks") for key in DEMOS], prevent_initial_call=True)
    def change_controls(_reset, _dataset, _clear_employer, _clear_pay, *_demos):
        if ctx.triggered_id == "clear-employer":
            return None, *([no_update] * 9)
        if ctx.triggered_id == "clear-pay":
            return no_update, None, None, *([no_update] * 7)
        if ctx.triggered_id == "demo-google":
            return "GOOGLE LLC", None, None, "us", 1, 1, "focus", "all", 100, "share"
        return None, None, None, "us", 1, 1, "focus", "all", 100, "share"

    @app.callback(Output("metrics", "children"), Output("employer-chart", "figure"),
                  Output("wage-chart", "figure"), Output("level-chart", "figure"),
                  Output("map-data", "data"), Output("comparison-label", "children"),
                  Output("coverage-note", "children"), Output("city-detail", "children"),
                  Output("color-labels", "children"), Output("query-error", "children"),
                  Output("view-insights", "children"),
                  Output("city-catalog", "data"), Output("active-filter-summary", "children"),
                  Output("clear-employer", "hidden"), Output("clear-pay", "hidden"),
                  Output("sensitivity-chart", "figure"), Output("sensitivity-note", "children"),
                  Output("level-quality", "children"),
                  Output("view-ready", "data"), Output("sensitivity-title", "children"),
                  Output("city-summary-title", "children"), Output("concentration-chart", "figure"),
                  Output("concentration-note", "children"), Output("city-scatter", "figure"),
                  Output("scatter-note", "children"),
                  Input("dataset", "value"), Input("employer", "value"),
                  Input("wage-min", "value"), Input("wage-max", "value"), Input("selection", "data"),
                  Input("wage-range", "value"), Input("level-basis", "value"),
                  Input("scatter-min", "value"), Input("concentration-basis", "value"))
    def update_view(dataset, employer, wage_min, wage_max, selected, wage_range, level_basis, minimum, basis):
        try:
            filters = Filters(employer, wage_min, wage_max, tuple(selected or []))
            result = service.explore(dataset, filters)
            # These controls only change a single graphic. Do not send the map and
            # thousands of city rows back to the client when the cohort is unchanged.
            changes = set(ctx.triggered_prop_ids.values())
            if changes == {"concentration-basis"}:
                return partial_view({"concentration-chart": concentration_figure(result, basis)})
            if changes == {"wage-range"}:
                return partial_view({"wage-chart": wage_distribution(result, wage_range == "full")})
            summary = result["summary"]
            metrics = [metric("Unique LCA cases", f"{summary['cases']:,}", "Current employer and pay filters"),
                       metric("Median annual pay", money(summary["median_wage"]), "Reported lower bound · USD"),
                       metric("Employer legal names", f"{summary['employers']:,}", "Standardized names"),
                       metric("Worksite cities", f"{summary['cities']:,}", "First worksite · city and state")]
            scope_label = "Selected cities" if filters.cities else "National comparison"
            comparison = scope_label + " · " + " vs ".join(result["scopes"]) + f" · {result['detail_cases']:,} cases"
            if employer:
                comparison += f" · {employer}"
            if wage_min is not None or wage_max is not None:
                comparison += " · Pay-filtered distribution"
            catalog = result["city_catalog"]
            detail = city_summary(catalog, filters.cities)
            eligible = sum(row["cases"] >= minimum for row in catalog)
            scatter_note = (f"{eligible:,} cities nationwide with at least {minimum:,} "
                            f"{'case' if minimum == 1 else 'cases'}, including cities without map coordinates.")
            if any(r["city_id"] in filters.cities and r["cases"] < minimum for r in catalog):
                scatter_note += " Selected cities below the cutoff stay visible but do not affect the lines."
            if not eligible:
                scatter_note = "No cities reach this minimum. Lower the cutoff to see more cities."
            if changes == {"scatter-min"}:
                return partial_view({"city-scatter": scatter_figure(catalog, filters.cities, minimum),
                                     "scatter-note": scatter_note})
            if summary["cases"]:
                coverage = [html.Strong(f"{summary['located'] / summary['cases']:.1%} mapped"),
                            html.Span(f"{summary['located']:,} of {summary['cases']:,} cases")]
            else:
                coverage = [html.Strong("Map coverage: no cases"), html.Span("Broaden the employer or annual pay filters.")]
            color = result["color_range"]
            insights = [html.Article([
                html.Span(card["scope"], className="insight-scope"),
                html.H3(card["title"]), html.Strong(card["value"], className="insight-value"),
                html.P(card["note"]),
            ], className="insight-card") for card in view_insights(result, repository.settings.small_sample_n)]
            pay_parts = []
            if wage_min is not None:
                pay_parts.append(f"at least {money(wage_min)}")
            if wage_max is not None:
                pay_parts.append(f"at most {money(wage_max)}")
            active = f"Employer: {employer or 'All employers'} · Annual pay: {'; '.join(pay_parts) or 'Any'}"
            insights = [html.Strong(comparison_headline(result)),
                        html.Details([html.Summary("More findings"), html.Div(insights, className="insight-grid")])]
            sensitivity_notes = range_table(result)
            mix = [] if employer else [html.P([
                html.Strong(row["scope"]), html.Span(f"{row['employers']:,} legal names"),
                html.Strong(f"Top 10 · {1 - row['remaining']/row['total']:.1%}")])
                for row in ordered(result, "concentration")]
            level_notes = []
            for scope in result["scopes"]:
                total = sum(row["cases"] for row in result["heat"] if row["scope"] == scope)
                unknown = sum(row["cases"] for row in result["heat"] if row["scope"] == scope and row["wage_level"] == "N/A")
                if total:
                    level_notes.append(html.P(f"{scope}: N/A {unknown:,}/{total:,} ({unknown/total:.1%}); known I–IV {total-unknown:,}. "
                                              + ("Percentages use known cases only." if level_basis == "known" else "Percentages use all cases.")))
            if changes == {"level-basis"}:
                return partial_view({"level-chart": wage_levels(result, level_basis == "known"),
                                     "level-quality": level_notes})
            return (metrics, employer_ranking(result), wage_distribution(result, wage_range == "full"), wage_levels(result, level_basis == "known"),
                    map_payload(result, filters.cities, repository.settings.small_sample_n),
                    comparison, coverage, detail,
                    [html.Span(money(color["low"])), html.Span(money(color["high"]))], "", insights,
                    result["city_catalog"], active, not bool(employer), not pay_parts,
                    wage_sensitivity(result), sensitivity_notes, level_notes, dataset,
                    sensitivity_headline(result), "Selected cities" if filters.cities else "Leading cities by filings",
                    concentration_figure(result, basis), mix, scatter_figure(catalog, filters.cities, minimum), scatter_note)
        except ValueError as error:
            return partial_view({"query-error": str(error) + " Previous valid results remain visible."})
        except Exception:
            logger.exception("Explorer query failed")
            return partial_view({"query-error": "The data could not be loaded. Previous valid results remain visible."})

    app.clientside_callback(
        """function(payload, camera, height, opacity, reset, catalog, command) {
            return window.h1bMap.update(payload, camera, height, opacity, reset, catalog, command);
        }""", Output("map-sink", "children"), Input("map-data", "data"),
        Input("camera", "value"), Input("height-scale", "value"), Input("map-opacity", "value"),
        Input("reset", "n_clicks"), Input("city-catalog", "data"), Input("view-command", "data"))
