"""Build the browser-only edition of H-1B Atlas from the pinned Dash app."""
import argparse
import hashlib
import json
import re
import shutil
from pathlib import Path
from urllib.parse import urlsplit

import dash
import plotly
from dash import ClientsideFunction, Dash, Input, State
from plotly.utils import PlotlyJSONEncoder

from h1b_explorer.config import PACKAGE_ROOT, PROJECT_ROOT, Settings
from h1b_explorer.data.repository import Repository
from h1b_explorer.domain import WAGE_LEVELS, Filters
from h1b_explorer.services import ExplorerService
from h1b_explorer.visualization.comparisons import concentration_figure, scatter_figure
from h1b_explorer.visualization.figures import (
    employer_ranking,
    empty_figure,
    wage_distribution,
    wage_levels,
    wage_sensitivity,
)
from h1b_explorer.visualization.map import DISPLAY_POINTS
from h1b_explorer.visualization.palette import (
    CONTEXT,
    FOCUS_PALETTE,
    LEVEL_SCALE,
    SERIES,
    UNKNOWN_SCALE,
    VALUE_SCALE,
    rgb,
)
from h1b_explorer.web.app import create_app
from h1b_explorer.web.callbacks import DEMOS, REGIONS, method_notes

PAGES = PROJECT_ROOT / "pages"
ASSETS = PACKAGE_ROOT / "assets"


def serialize(obj):
    return json.dumps(obj, cls=PlotlyJSONEncoder, separators=(",", ":"), ensure_ascii=False)


def figure_styles(repository, dataset):
    """Keep Python's axes, hover formats and trace styling without embedding sample values."""
    selection = DEMOS["demo-national"]
    view = ExplorerService(repository).explore(dataset, Filters(cities=selection))
    figures = {
        "scatter": scatter_figure(view["city_catalog"], selection),
        "boxes": wage_distribution(view),
        "employer": employer_ranking(view),
        "mix": concentration_figure(view),
        "levels": wage_levels(view),
        "paired": wage_sensitivity(view),
        "empty": empty_figure(""),
    }
    styles = {}
    for name, fig in figures.items():
        spec = fig.to_plotly_json()
        layout = spec["layout"]
        layout.pop("template", None)
        layout["meta"] = {"palette": FOCUS_PALETTE}
        traces = {}
        for item in spec["data"]:
            key = item["type"]
            if name == "scatter":
                key = item["mode"]
            elif name in ("mix", "paired"):
                key = item["name"]
            if key in traces:
                continue
            for field in ("x", "y", "z", "text", "customdata", "meta", "lowerfence",
                          "upperfence", "median", "q1", "q3"):
                item.pop(field, None)
            traces[key] = item
        styles[name] = {"layout": layout, "traces": traces}
    return styles


def data_bundle(repo, dataset):
    """One row per filing, wage-sorted for exact quantiles after any filter.

    The export omits case IDs, dates and unused raw columns. Store partial
    geographic coverage per filing, including the Mountain View exception.
    """
    snap = repo.snapshot(dataset)
    m = snap.manifest
    if hashlib.sha256(snap.path.read_bytes()).hexdigest() != m["parquet_sha256"]:
        raise ValueError("Snapshot checksum mismatch")
    with repo.connection(snap) as db:
        places = db.execute("""
            SELECT city_id, any_value(city_label), max(latitude), max(longitude)
            FROM cases GROUP BY city_id ORDER BY city_id
        """).fetchall()
        employers = db.execute("""
            SELECT employer, count(*) n FROM cases GROUP BY employer ORDER BY n DESC, employer
        """).fetchall()
        cities, names = {c[0]: i for i, c in enumerate(places)}, {e[0]: i for i, e in enumerate(employers)}
        levels = {v: i for i, v in enumerate(WAGE_LEVELS)}
        cases = [
            (cities[c], names[e], w, upper, levels[level], int(loc))
            for c, e, w, upper, level, loc in db.execute("""
                SELECT city_id, employer, wage, wage_upper, wage_level, located
                FROM cases ORDER BY wage, case_id
            """).fetchall()
        ]
    if len(cases) != m["quality"]["eligible_cases"]:
        raise ValueError("Incorrect number of filings")
    for key, pos in DISPLAY_POINTS.items():
        if key in cities:
            i = cities[key]
            places[i] = (*places[i][:2], pos["latitude"], pos["longitude"])
    opts = repo.options(dataset)
    return {
        "places": places, "employers": employers, "cases": cases, "levels": WAGE_LEVELS,
        "maxCity": opts["max_cases"], "maxState": opts["max_state_cases"],
        "limits": opts["color"], "colors": SERIES, "context": rgb(CONTEXT),
        "scale": [[x, rgb(c)] for x, c in VALUE_SCALE], "levelScale": LEVEL_SCALE,
        "unknownScale": UNKNOWN_SCALE, "demos": DEMOS, "regions": sorted(REGIONS),
        "description": method_notes(m), "styles": figure_styles(repo, dataset),
        "period": f"{m['label']} · {m['period_start']} – {m['period_end']}",
        "metadata": {
            **{key: m[key] for key in ("dataset_id", "period_start", "period_end",
                                       "cohort", "wage_definition")},
            "snapshot_sha256": m["parquet_sha256"],
            "source_url": "; ".join(s["url"] for s in m["sources"]),
        },
    }


def build(destination, prefix):
    prefix = "/" + prefix.strip("/") + "/" if prefix.strip("/") else "/"
    dest = Path(destination).resolve()
    dest.mkdir(parents=True, exist_ok=True)
    settings = Settings(data_dir=PROJECT_ROOT / "data/geocoded")
    repo = Repository(settings)
    data = data_bundle(repo, settings.default_dataset)
    source = create_app(settings)
    public = Dash("atlas_pages", title=source.title, assets_folder=str(ASSETS),
                  assets_ignore=r"(deck\.gl-|maplibre-gl-).*\.js",
                  requests_pathname_prefix=prefix, routes_pathname_prefix="/",
                  update_title="Updating comparison…")
    public.layout = source.layout
    # Derive callback signatures from the application. Every callback runs
    # client-side, so a visitor never needs a running Python endpoint.
    for cb in source.callback_map.values():
        name = cb["callback"].__name__ if "callback" in cb else "map"
        public.clientside_callback(
            ClientsideFunction(namespace="atlas", function_name=name), cb["output"],
            [Input(i["id"], i["property"]) for i in cb["inputs"]],
            [State(i["id"], i["property"]) for i in cb["state"]],
            prevent_initial_call=name == "change_controls",
        )
    web = public.server.test_client()
    html = web.get("/").get_data(as_text=True)
    for route in ("/_dash-layout", "/_dash-dependencies", "/_favicon.ico"):
        response = web.get(route)
        if response.status_code != 200:
            raise RuntimeError(route)
        path = route.lstrip("/") + (".json" if route.startswith("/_dash-") else "")
        (dest / path).write_bytes(response.data)
    shutil.copytree(ASSETS, dest / "assets", dirs_exist_ok=True)
    suite = dest / "_dash-component-suites"
    package = Path(dash.__file__).parent
    for sub in ("dcc", "html", "dash_table", "deps", "dash-renderer/build"):
        for asset in (package / sub).rglob("*"):
            if asset.is_file() and asset.suffix in (".js", ".css", ".woff", ".woff2") and not asset.name.endswith(".dev.js"):
                target = suite / "dash" / asset.relative_to(package)
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(asset, target)
    for url in re.findall(r'(?:src|href)="([^"\s]+)"', html):
        route = urlsplit(url).path.removeprefix(prefix)
        if route.startswith("_dash-component-suites/"):
            response = web.get("/" + route)
            if response.status_code != 200:
                raise RuntimeError(route)
            (dest / route).write_bytes(response.data)
    plot = suite / "plotly/package_data/plotly.min.js"
    plot.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(Path(plotly.__file__).parent / "package_data/plotly.min.js", plot)
    bundle = serialize(data)
    (dest / "snapshot.json").write_text(bundle)
    scripts = ("query.js", "charts.js", "callbacks.js")
    for name in scripts:
        shutil.copyfile(PAGES / name, dest / name)
    version = hashlib.sha256(b"".join((dest / x).read_bytes() for x in
                             (*scripts, "snapshot.json", "_dash-layout.json", "_dash-dependencies.json"))).hexdigest()[:16]
    tags = "".join(f'<script src="{prefix}{name}?v={version}"></script>\n' for name in scripts)
    html = html.replace('<script id="_dash-renderer"', tags + '<script id="_dash-renderer"')
    html = html.replace("var renderer = new DashRenderer();",
                        "window.atlasReady.then(function(){window.renderer = new DashRenderer();});")
    html = html.replace("</head>", f'<meta name="atlas-version" content="{version}">'
                        f'<link rel="preload" as="fetch" crossorigin="anonymous" href="{prefix}snapshot.json?v={version}"></head>')
    (dest / "index.html").write_text(html)
    (dest / ".nojekyll").touch()
    print(f"Built {dest} at {prefix} with {len(data['cases']):,} filings")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--prefix", default="/H-1B-Software-Filings-and-Wages-in-3D/")
    options = parser.parse_args()
    build(options.destination, options.prefix)
