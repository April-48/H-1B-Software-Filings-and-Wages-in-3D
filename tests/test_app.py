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
    assert client.get("/assets/vendor/deck.gl-9.1.14.min.js").status_code == 200
    assert client.get("/assets/vendor/maplibre-gl-4.7.1.min.js").status_code == 200
    assert client.get("/assets/vendor/maplibre-gl-4.7.1.css").status_code == 200


def test_no_data_shows_setup_instructions(tmp_path):
    from h1b_explorer.config import Settings
    app = create_app(Settings(tmp_path))
    client = app.server.test_client()
    assert client.get("/healthz").status_code == 503
    assert b"No processed dataset" in client.get("/_dash-layout").data
