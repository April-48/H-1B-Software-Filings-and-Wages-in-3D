import logging

from dash import Input, Output, State, ctx, html, no_update

from h1b_explorer.domain import Filters, toggle_city
from h1b_explorer.services import ExplorerService
from h1b_explorer.visualization.figures import employer_ranking, wage_distribution, wage_levels
from h1b_explorer.visualization.insights import view_insights
from h1b_explorer.visualization.map import map_payload

logger = logging.getLogger(__name__)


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
        html.P("City/state names are matched to Census representative points. An explicit alias file combines listed NYC neighborhoods into New York. Ambiguous or unmatched places stay in totals but are omitted from the map. Small samples (n < 10) are flagged, not removed."),
        html.Table([html.Thead(html.Tr([html.Th("Filter"), html.Th("Removed"), html.Th("Remaining")])),
                    html.Tbody([html.Tr([html.Td(row["step"]), html.Td(f"{row['removed']:,}"),
                                        html.Td(f"{row['remaining']:,}")]) for row in quality["steps"]])]),
        html.P(f"Observed decision dates: {quality['decision_min']} to {quality['decision_max']}. Prepared {manifest['created_at'][:10]}."),
        html.P("LCA prevailing-wage levels are displayed as disclosed; no lottery probability is estimated. Employer names are standardized for capitalization and whitespace; legal entities are not merged into parent companies."),
    ]


def register_callbacks(app, service: ExplorerService):
    repository = service.repository

    @app.callback(Output("period-label", "children"),
                  Output("methodology-content", "children"), Input("dataset", "value"))
    def dataset_metadata(dataset):
        manifest = repository.snapshot(dataset).manifest
        return (f"{manifest['label']} · {manifest['period_start']} – {manifest['period_end']}",
                method_notes(manifest))

    @app.callback(Output("city-a", "options"), Output("city-b", "options"),
                  Output("city-b", "disabled"), Output("city-b", "placeholder"),
                  Input("dataset", "value"), Input("city-a", "value"), Input("city-b", "value"))
    def city_options(dataset, city_a, city_b):
        cities = repository.options(dataset)["cities"]
        return ([{**city, "disabled": city["value"] == city_b} for city in cities],
                [{**city, "disabled": city["value"] == city_a} for city in cities],
                not bool(city_a), "Search second city" if city_a else "Choose City A first")

    @app.callback(Output("employer", "options"), Input("employer", "search_value"),
                  Input("dataset", "value"), Input("employer", "value"))
    def employer_options(search, dataset, selected):
        return repository.employers(dataset, search, selected)

    @app.callback(Output("selection", "data"), Output("city-a", "value"), Output("city-b", "value"),
                  Output("selection-message", "children"), Output("clear-cities", "disabled"),
                  Input("city-a", "value"), Input("city-b", "value"),
                  Input("map-click", "data"), Input("clear-cities", "n_clicks"), Input("reset", "n_clicks"),
                  Input("dataset", "value"), State("selection", "data"))
    def select_cities(city_a, city_b, click, _clear, _reset, _dataset, previous):
        trigger = ctx.triggered_id
        message = ""
        if trigger in ("reset", "dataset", "clear-cities", None) or (trigger == "map-click" and click and click.get("clear")):
            values = []
        elif trigger == "map-click" and click and click.get("city_id"):
            values, message = toggle_city(previous, click["city_id"])
            if message:
                message = "Two cities are selected. Use City A or City B above to replace one."
        elif city_a and city_a == city_b:
            values = previous or [city_a]
            message = "Choose a different city for City B."
        else:
            values = [city for city in (city_a, city_b) if city]
            if trigger == "city-a" and not city_a and city_b:
                message = "The remaining city moved to City A. Use Clear both to return to the national view."
        return values, values[0] if values else None, values[1] if len(values) > 1 else None, message, not bool(values)

    @app.callback(Output("employer", "value"), Output("wage-min", "value"),
                  Output("wage-max", "value"), Output("camera", "value"),
                  Output("height-scale", "value"), Output("map-opacity", "value"),
                  Output("wage-range", "value"),
                  Input("reset", "n_clicks"), Input("dataset", "value"), prevent_initial_call=True)
    def change_controls(_reset, _dataset):
        return None, None, None, "us", 1, 1, "focus"

    @app.callback(Output("metrics", "children"), Output("employer-chart", "figure"),
                  Output("wage-chart", "figure"), Output("level-chart", "figure"),
                  Output("map-data", "data"), Output("comparison-label", "children"),
                  Output("coverage-note", "children"), Output("city-detail", "children"),
                  Output("color-labels", "children"), Output("query-error", "children"),
                  Output("view-insights", "children"),
                  Input("dataset", "value"), Input("employer", "value"),
                  Input("wage-min", "value"), Input("wage-max", "value"), Input("selection", "data"),
                  Input("wage-range", "value"))
    def update_view(dataset, employer, wage_min, wage_max, selected, wage_range):
        try:
            filters = Filters(employer, wage_min, wage_max, tuple(selected or []))
            result = service.explore(dataset, filters)
            summary = result["summary"]
            metrics = [metric("Unique LCA cases", f"{summary['cases']:,}", "Current employer and pay filters"),
                       metric("Median reported annual pay", money(summary["median_wage"]), "Annual wage lower bound · USD"),
                       metric("Employers", f"{summary['employers']:,}", "Distinct standardized legal names"),
                       metric("Worksite cities", f"{summary['cities']:,}", "First worksite · city and state")]
            comparison = " vs ".join(result["scopes"]) + f" · {result['detail_cases']:,} cases"
            if wage_min is not None or wage_max is not None:
                comparison += " · Pay-filtered distribution"
            mapped = {c["city_id"]: c for c in result["cities"]}
            detail = []
            for city in filters.cities:
                row = mapped.get(city)
                label = city.split("|", 1)[1].title() + ", " + city.split("|", 1)[0]
                if row:
                    small = " · Small sample (n < 10)" if row["cases"] < 10 else ""
                    detail.append(html.Div([html.Strong(label),
                        html.Span(f"{row['cases']:,} cases · {money(row['median_wage'])} median{small}")]))
                else:
                    detail.append(html.Div([html.Strong(label), html.Span("No mapped cases under current filters. See comparison charts for any unlocated records.")]))
            if not detail:
                detail = html.P("Search City A and City B above to compare their employers, wages and wage levels. Map columns are an optional selection shortcut.")
            coverage = f"{summary['located']:,} of {summary['cases']:,} filtered cases are located on the map. {summary['cases']-summary['located']:,} unmatched cases remain in totals."
            color = result["color_range"]
            insights = [html.Article([
                html.Span(card["scope"], className="insight-scope"),
                html.H3(card["title"]), html.Strong(card["value"], className="insight-value"),
                html.P(card["note"]),
            ], className="insight-card") for card in view_insights(result, repository.settings.small_sample_n)]
            return (metrics, employer_ranking(result), wage_distribution(result, wage_range == "full"), wage_levels(result),
                    map_payload(result, filters.cities, repository.settings.small_sample_n),
                    comparison, coverage, detail,
                    [html.Span(money(color["low"])), html.Span(money(color["high"]))], "", insights)
        except ValueError as error:
            return (*([no_update] * 9), str(error) + " Previous valid results remain visible.", no_update)
        except Exception:
            logger.exception("Explorer query failed")
            return (*([no_update] * 9), "The data could not be loaded. Check the server log and processed snapshot.", no_update)

    app.clientside_callback(
        """function(payload, camera, height, opacity, reset, streetA, streetB, pairClicks, cityA, cityB) {
            const trigger = window.dash_clientside.callback_context.triggered.map(item => item.prop_id).join('|');
            return window.h1bMap.update(payload, camera, height, opacity, reset, cityA, cityB, trigger);
        }""", Output("map-sink", "children"), Input("map-data", "data"),
        Input("camera", "value"), Input("height-scale", "value"), Input("map-opacity", "value"),
        Input("reset", "n_clicks"), Input("street-city-a", "n_clicks"), Input("street-city-b", "n_clicks"),
        Input("view-city-pair", "n_clicks"),
        State("city-a", "value"), State("city-b", "value"))
