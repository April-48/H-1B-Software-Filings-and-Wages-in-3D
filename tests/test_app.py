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
    for component_id in ("city-a", "city-b"):
        city = props_for(layout, component_id)
        assert city["value"] is None
        assert city["searchable"] and city["clearable"]
    assert props_for(layout, "city-b")["disabled"]
    assert props_for(layout, "clear-cities")["disabled"]
    assert props_for(layout, "street-city-a")["disabled"]
    assert props_for(layout, "street-city-b")["disabled"]
    assert props_for(layout, "map-focus-city") is None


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
