from h1b_explorer.web.app import create_app


def callback_request(app, client, output_id, inputs, changed, state=None):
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


def test_search_fields_replace_clear_and_sync_map_shortcuts(repository):
    app = create_app(repository.settings)
    client = app.server.test_client()
    values = {"city-a": None, "city-b": None, "map-click": None,
              "clear-cities": 0, "reset": 0, "dataset": "fy2026-q3"}
    selected = []

    def select(changed, value):
        nonlocal selected
        component, _prop = changed.split(".")
        values[component] = value
        result = callback_request(app, client, "selection", values, changed, {"selection": selected})
        selected = result["selection"]["data"]
        values["city-a"] = result["city-a"]["value"]
        values["city-b"] = result["city-b"]["value"]
        assert result["clear-cities"]["disabled"] == (not selected)
        return result

    select("city-a.value", "NY|ALPHA")
    assert selected == ["NY|ALPHA"]
    select("city-b.value", "WA|BETA")
    assert selected == ["NY|ALPHA", "WA|BETA"]
    duplicate = select("city-b.value", "NY|ALPHA")
    assert selected == ["NY|ALPHA", "WA|BETA"]
    assert "different city" in duplicate["selection-message"]["children"]
    select("city-b.value", "TX|UNRESOLVED")
    assert selected == ["NY|ALPHA", "TX|UNRESOLVED"]
    select("city-a.value", None)
    assert selected == ["TX|UNRESOLVED"]
    assert values["city-a"] == "TX|UNRESOLVED" and values["city-b"] is None
    select("map-click.data", {"city_id": "WA|BETA", "event_id": 1})
    assert selected == ["TX|UNRESOLVED", "WA|BETA"]
    select("map-click.data", {"clear": True, "event_id": 2})
    assert selected == [] and values["city-a"] is None and values["city-b"] is None
    select("city-a.value", "NY|ALPHA")
    select("clear-cities.n_clicks", 1)
    assert selected == []
    select("city-a.value", "NY|ALPHA")
    select("reset.n_clicks", 1)
    assert selected == []


def test_city_choices_prevent_duplicate_comparisons(repository):
    app = create_app(repository.settings)
    client = app.server.test_client()
    result = callback_request(app, client, "city-a", {
        "dataset": "fy2026-q3", "city-a": "NY|ALPHA", "city-b": "WA|BETA",
    }, "city-b.value")
    assert not result["city-b"]["disabled"]
    assert next(option for option in result["city-b"]["options"] if option["value"] == "NY|ALPHA")["disabled"]
    assert next(option for option in result["city-a"]["options"] if option["value"] == "WA|BETA")["disabled"]
    assert any(option["value"] == "TX|UNRESOLVED" for option in result["city-a"]["options"])
