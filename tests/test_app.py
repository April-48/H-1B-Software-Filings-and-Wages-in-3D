from h1b_explorer.web.app import create_app


def test_app_factory_health_and_layout(repository):
    app = create_app(repository.settings)
    client = app.server.test_client()
    assert client.get("/healthz").json == {"status": "ok", "datasets": ["fy2026-q3"]}
    assert client.get("/").status_code == 200
    assert client.get("/_dash-layout").status_code == 200
    assert client.get("/assets/explorer-map.js").status_code == 200
    assert client.get("/assets/basemap.js").status_code == 200
    assert client.get("/assets/map-surface.js").status_code == 200
    assert client.get("/assets/map-surface.css").status_code == 200
    assert client.get("/assets/chart-interactions.js").status_code == 200
    assert client.get("/assets/chart-interactions.css").status_code == 200
    assert client.get("/assets/map-tooltip.js").status_code == 200
    assert client.get("/assets/map-tooltip.css").status_code == 200
    assert client.get("/assets/popup-position.js").status_code == 200


def test_city_search_starts_empty_and_can_be_cleared(repository):
    app = create_app(repository.settings)

    def props_for(tree, component_id):
        if isinstance(tree, dict):
            props = tree.get("props", {})
            if props.get("id") == component_id:
                return props
            return props_for(props.get("children", []), component_id)
        if isinstance(tree, list):
            return next((result for item in tree if (result := props_for(item, component_id))), None)
        return None

    layout = app.server.test_client().get("/_dash-layout").json
    stage = props_for(layout, "map-stage")
    toolbar = stage["children"][0]["props"]
    assert [child["props"].get("id") for child in toolbar["children"][:2]] == [
        "map-settings", "map-overlay-controls",
    ]
    assert props_for(layout, "selection")["data"] == []
    assert props_for(layout, "clear-cities")["disabled"]
    assert props_for(layout, "city-browser-host") is not None
    assert props_for(layout, "scatter-min")["value"] == 100
    assert props_for(layout, "concentration-basis")["value"] == "share"
    for obsolete in ("city-a", "city-b", "extra-cities"):
        assert props_for(layout, obsolete) is None
    assert props_for(layout, "map-focus-city") is None
    for name in ("demo-cities", "demo-google", "demo-national", "demo-nearby", "demo-bay", "demo-east", "demo-sound"):
        assert props_for(layout, name)["disabled"]
    assert props_for(layout, "view-ready")["data"] is None


def test_local_map_engine_assets_are_served(repository):
    client = create_app(repository.settings).server.test_client()
    assert client.get("/assets/vendor/deck.gl-9.1.14.min.js").status_code == 200
    assert client.get("/assets/vendor/maplibre-gl-4.7.1.min.js").status_code == 200
    assert client.get("/assets/vendor/maplibre-gl-4.7.1.css").status_code == 200


def test_no_data_shows_setup_instructions(tmp_path):
    from h1b_explorer.config import Settings
    app = create_app(Settings(tmp_path))
    client = app.server.test_client()
    assert client.get("/healthz").status_code == 503
    assert b"No processed dataset" in client.get("/_dash-layout").data


def test_analysis_layout_preserves_all_graphs_and_exposes_levels_directly(repository):
    client = create_app(repository.settings).server.test_client()
    layout = client.get("/_dash-layout").json

    def components(node):
        if isinstance(node, list):
            for child in node:
                yield from components(child)
        elif isinstance(node, dict) and "props" in node:
            yield node
            yield from components(node["props"].get("children"))

    nodes = list(components(layout))
    by_id = {item["props"]["id"]: item for item in nodes if "id" in item["props"]}
    tabs = [item["props"] for item in nodes if item["props"].get("role") == "tab"]
    assert [t["children"] for t in tabs] == ["Cities", "Employers", "Pay", "Wage levels"]
    for i, tab in enumerate(tabs):
        panel = by_id[tab["aria-controls"]]
        assert panel["props"]["role"] == "tabpanel"
        assert panel["props"]["aria-labelledby"] == tab["id"]
        assert panel["props"]["hidden"] == (i != 0)
        assert tab["aria-selected"] == ("true" if i == 0 else "false")
        assert tab["tabIndex"] == (0 if i == 0 else -1)
    for parent, graph_ids in {
        "view-cities": ["city-scatter"],
        "view-employers": ["employer-chart", "concentration-chart"],
        "view-pay": ["wage-chart"],
        "view-levels": ["level-chart"],
        "advanced-analysis": ["sensitivity-chart"],
    }.items():
        assert [item["props"]["id"] for item in components(by_id[parent]) if item["type"] == "Graph"] == graph_ids
    assert not by_id["advanced-analysis"]["props"].get("open")
    assert client.get("/assets/analysis-tabs.js").status_code == 200
