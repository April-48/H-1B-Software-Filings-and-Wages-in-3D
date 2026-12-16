"""The only entry point for network access, preparation and serving."""

import argparse
import json
import logging
from pathlib import Path

from h1b_explorer.config import PROJECT_ROOT, DatasetSpec, Settings


def main(argv=None):
    parser = argparse.ArgumentParser(description="H-1B Software Filings and Wages in 3D")
    sub = parser.add_subparsers(dest="command", required=True)
    serve = sub.add_parser("serve", help="Start the Dash explorer")
    serve.add_argument("--host", default="127.0.0.1")
    serve.add_argument("--port", type=int, default=8051)
    serve.add_argument("--debug", action="store_true")
    download = sub.add_parser("download", help="Download official sources explicitly")
    download.add_argument("--dataset", default="fy2026-q3")
    download.add_argument("--raw-dir", type=Path, default=PROJECT_ROOT / "data/raw")
    prepare = sub.add_parser("prepare", help="Publish an immutable processed snapshot")
    prepare.add_argument("--dataset", default="fy2026-q3")
    prepare.add_argument("--source", type=Path, action="append", help="Repeat for each source file; defaults to Q1 through selected quarter")
    prepare.add_argument("--gazetteer", type=Path, default=PROJECT_ROOT / "data/raw/2025_Gaz_place_national.zip")
    prepare.add_argument("--aliases", type=Path, default=PROJECT_ROOT / "config/city_aliases.csv")
    prepare.add_argument("--place-overrides", type=Path, default=PROJECT_ROOT / "config/city_place_overrides.csv")
    prepare.add_argument("--output", type=Path)
    sub.add_parser("inspect", help="Print snapshot metadata and data coverage")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    try:
        if args.command == "serve":
            from h1b_explorer.web.app import create_app
            # Keep the development overlay off the charts while retaining hot reload.
            create_app().run(host=args.host, port=args.port, debug=args.debug, dev_tools_ui=False)
        elif args.command == "download":
            from h1b_explorer.data.download import GAZETTEER_URL, download_file, source_url
            spec = DatasetSpec.parse(args.dataset)
            files = [(source_url(DatasetSpec.parse(f"fy{spec.fiscal_year}-q{q}")),
                      args.raw_dir / f"LCA_Disclosure_Data_FY{spec.fiscal_year}_Q{q}.xlsx")
                     for q in range(1, spec.quarter + 1)]
            files.append((GAZETTEER_URL, args.raw_dir / "2025_Gaz_place_national.zip"))
            for url, path in files:
                if path.exists():
                    print(f"Already present: {path}")
                else:
                    print(f"Downloaded: {download_file(url, path)}")
        elif args.command == "prepare":
            from h1b_explorer.data.prepare import prepare_dataset
            spec = DatasetSpec.parse(args.dataset)
            source = args.source or [PROJECT_ROOT / f"data/raw/LCA_Disclosure_Data_FY{spec.fiscal_year}_Q{q}.xlsx"
                                     for q in range(1, spec.quarter + 1)]
            output = args.output or Settings.from_env().data_dir / spec.dataset_id
            print(json.dumps(prepare_dataset(source, args.gazetteer, output, spec, args.aliases, args.place_overrides), indent=2))
        else:
            from h1b_explorer.data.repository import Repository
            repo = Repository(Settings.from_env())
            print(json.dumps({k: s.manifest for k, s in repo.snapshots.items()}, indent=2))
    except (ValueError, FileNotFoundError, FileExistsError) as error:
        parser.exit(2, f"Error: {error}\n")
