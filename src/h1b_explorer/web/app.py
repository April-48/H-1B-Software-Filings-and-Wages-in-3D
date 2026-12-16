from dash import Dash

from h1b_explorer.config import PACKAGE_ROOT, Settings
from h1b_explorer.data.repository import Repository
from h1b_explorer.services import ExplorerService
from h1b_explorer.web.callbacks import register_callbacks
from h1b_explorer.web.layout import build_layout


def create_app(settings: Settings | None = None) -> Dash:
    settings = settings or Settings.from_env()
    repository = Repository(settings)
    app = Dash(__name__, assets_folder=str(PACKAGE_ROOT / "assets"),
               assets_ignore=r"(deck\.gl-|maplibre-gl-).*\.js", title="H-1B Software Filings & Reported Wages",
               update_title="Updating comparison…")
    app.layout = build_layout(repository, settings.default_dataset)
    if repository.snapshots:
        register_callbacks(app, ExplorerService(repository))

    @app.server.get("/healthz")
    def health():
        return {"status": "ok" if repository.snapshots else "missing-data",
                "datasets": list(repository.snapshots)}, 200 if repository.snapshots else 503

    return app
