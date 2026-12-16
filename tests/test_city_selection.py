from h1b_explorer.web.app import create_app
from h1b_explorer.web.discovery import ranking_table


def callback_request(app, client, output_id, inputs, changed, state=None):
    inputs = {"demo-cities": 0, "demo-google": 0, "demo-national": 0, "demo-nearby": 0,
              "demo-sound": 0, "demo-bay": 0, "demo-east": 0, "city-scatter": None,
              "scatter-min": 100, "concentration-basis": "share", "level-basis": "all", "rank-pick": None, **inputs}
    key, callback = next((key, value) for key, value in app.callback_map.items()
                         if isinstance(value["output"], list)
                         if any(output.component_id == output_id for output in value["output"]))
    outputs = [{"id": output.component_id, "property": output.component_property}
               for output in callback["output"]]
    result = client.post("/_dash-update-component", json={
        "output": key, "outputs": outputs, "changedPropIds": [changed],
        "inputs": [{**item, "value": inputs[item["id"]]} for item in callback["inputs"]],
        "state": [{**item, "value": (state or {})[item["id"]]} for item in callback["state"]],
    })
    assert result.status_code == 200, result.data
    return result.json["response"]


def test_map_ranking_and_scatter_share_one_ordered_selection(repository):
    app = create_app(repository.settings)
    client = app.server.test_client()
    inputs = {"map-click": None, "clear-cities": 0, "reset": 0, "dataset": "fy2026-q3"}
    selected = []

    def select(changed, value):
        nonlocal selected
        inputs[changed.split(".")[0]] = value
        result = callback_request(app, client, "selection", inputs, changed, {"selection": selected})
        selected = result["selection"]["data"]
        assert result["clear-cities"]["disabled"] == (not selected)
        return result

    select("map-click.data", {"city_id": "NY|ALPHA"})
    select("rank-pick.data", {"city_id": "WA|BETA"})
    select("city-scatter.clickData", {"points": [{"customdata": ["TX|UNRESOLVED", "Unresolved, TX"]}]})
    assert selected == ["NY|ALPHA", "WA|BETA", "TX|UNRESOLVED"]
    select("rank-pick.data", {"city_id": "NY|ALPHA"})
    assert selected == ["WA|BETA", "TX|UNRESOLVED"]
    select("city-scatter.clickData", {"points": [{"customdata": ["TX|UNRESOLVED"]}]})
    assert selected == ["WA|BETA"]
    for action in ("clear-cities.n_clicks", "reset.n_clicks", "map-click.data"):
        select("map-click.data", {"city_id": "NY|ALPHA"})
        select(action, {"clear": True} if action == "map-click.data" else 1)
        assert not selected


def test_ranking_disables_only_additions_when_full():
    keys = ["WA|A", "CA|B", "OR|C", "CO|D", "NY|E"]
    table = ranking_table([dict(city_id=k, city_label=k, located_cases=1, cases=1, median_wage=1)
                           for k in keys], keys[:4])
    buttons = [row.children[-1].children for row in table.children[-1].children]
    assert [button.children for button in buttons] == ["Remove A", "Remove B", "Remove C", "Remove D", "+ Add"]
    assert [button.disabled for button in buttons] == [False]*4 + [True]


def test_scatter_at_limit_does_not_overwrite_chosen_cities(repository):
    app = create_app(repository.settings)
    previous = ["WA|A", "CA|B", "OR|C", "CO|D"]
    inputs = {"map-click": None, "clear-cities": 0, "reset": 0, "dataset": "fy2026-q3",
              "city-scatter": {"points": [{"customdata": ["NY|ALPHA"]}]}}
    result = callback_request(app, app.server.test_client(), "selection", inputs,
                              "city-scatter.clickData", {"selection": previous})
    assert result["selection"]["data"] == previous
    assert "Four cities" in result["selection-message"]["children"]


def test_empty_filters_and_invalid_range_preserve_consistent_view_context(repository):
    app = create_app(repository.settings)
    client = app.server.test_client()
    inputs = {"dataset": "fy2026-q3", "employer": "MISSING", "wage-min": None,
              "wage-max": None, "selection": ["NY|ALPHA"], "wage-range": "focus"}
    result = callback_request(app, client, "metrics", inputs, "employer.value")
    assert result["city-catalog"]["data"] == []
    assert result["view-ready"]["data"] == "fy2026-q3"
    assert "MISSING" in result["active-filter-summary"]["children"]
    assert "no cases" in str(result["coverage-note"])
    assert result["map-data"]["data"]["comparison"]["rows"][0]["cases"] == 0
    inputs.update({"wage-min": 150000, "wage-max": 100000})
    invalid = callback_request(app, client, "metrics", inputs, "wage-min.value")
    assert list(invalid) == ["query-error"]
    assert "Previous valid results remain visible" in invalid["query-error"]["children"]


def test_chart_settings_only_update_their_views_and_reset_together(repository):
    app = create_app(repository.settings)
    client = app.server.test_client()
    values = {"dataset": "fy2026-q3", "employer": None, "wage-min": None, "wage-max": None,
              "selection": ["NY|ALPHA", "WA|BETA"], "wage-range": "focus", "scatter-min": 2,
              "level-basis": "known", "concentration-basis": "count"}
    for control, outputs in [
        ("scatter-min", {"city-scatter", "scatter-note"}),
        ("concentration-basis", {"concentration-chart"}),
        ("level-basis", {"level-chart", "level-quality"}),
        ("wage-range", {"wage-chart"}),
    ]:
        response = callback_request(app, client, "metrics", values, control + ".value")
        assert set(response) == outputs
    reset = callback_request(app, client, "wage-min", dict(values, reset=1, **{
        "clear-pay": 0, "clear-employer": 0}), "reset.n_clicks")
    assert reset["scatter-min"]["value"] == 100
    assert reset["concentration-basis"]["value"] == "share"


def test_no_data_selection_and_position_keep_the_national_context(repository):
    app = create_app(repository.settings)
    response = callback_request(app, app.server.test_client(), "metrics", {
        "dataset": "fy2026-q3", "employer": None, "wage-min": None, "wage-max": None,
        "selection": ["WA|BETA", "TX|UNRESOLVED", "FL|ZERO", "NY|ALPHA"],
        "wage-range": "focus", "scatter-min": 1}, "selection.data")
    assert response["query-error"]["children"] == ""
    assert response["city-summary-title"]["children"] == "Selected cities"
    rows = response["map-data"]["data"]["comparison"]["rows"]
    assert [r["cases"] for r in rows] == [2, 1, 0, 3]
    assert [r["employer_count"] for r in rows] == [2, 1, 0, 2]
    assert rows[2]["top_ten_share"] is None
    assert rows[3]["top_ten_share"] == 1
    assert "3 of 4" in str(response["view-insights"])
