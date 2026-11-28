# Architecture and scaling

## Boundaries

The dependency direction is `web → service → repository`, with `visualization` consuming plain aggregated results. `config` and `domain` do not import Dash. Source ingestion is invoked through the CLI and is never part of a page callback or module import.

The first implementation uses a modular monolith: one deployable Python service with explicit internal boundaries. It does not require microservices, a queue or a persistent relational database for a fiscal disclosure snapshot. The data/repository boundary can later move behind an API without rewriting figure definitions or cohort rules.

The map uses a thin deck.gl browser adapter rather than an embedded pydeck HTML iframe. The adapter receives city aggregates, renders the layers and emits a city ID to Dash using `dash_clientside.set_props`. It owns camera state, not analytical filtering. Python remains responsible for the cohort, queries, quantiles, ranking and salary-color mapping.

`camera-controls.js` owns the native rotation/tilt inputs, zoom buttons and drag-mode buttons. A controlled view state in `explorer-map.js` synchronizes gestures and controls locally, including continuous 360° bearing, 0–80° pitch and zoom through level 18. Camera gestures do not call Python or rerun data queries. Camera state survives data-filter updates; explicit presets and reset actions restore the view. Column display sizes adapt to camera zoom, while elevations remain proportional to case counts on the dataset's fixed baseline.

`basemap.js` isolates the optional online street layer from the data and offline state geometry. deck.gl TileLayer and BitmapLayer load only the visible XYZ tiles at the appropriate resolution; renderer state and tile cache survive camera updates through stable layer IDs. Four concurrent requests, a 150 ms debounce and a 96-tile cache bound network and memory use. Browser HTTP caching is preserved. Cached lower-resolution tiles can fill gaps until more detailed tiles arrive. Turning street detail off removes the network layer; source failure leaves local state geometry and all analytical views available.

The tile URL and visible attribution are runtime settings, so a production deployment can select another provider without changing map code. No authentication credentials, source refresh, bulk tile prefetch or offline tile archiving are introduced. Automated UI checks use offline mode; online street detail is verified in a visible browser. Aggregate city columns are explicitly distinguished from exact worksite addresses at street zoom.

## Data flow

```text
Official quarterly Excel files + Census Gazetteer + reviewed aliases
  → offline preparation and coverage checks
  → unique-case, sorted, compressed Parquet + manifest + unmatched-place list
  → parameterized DuckDB queries
  → application service
  → Plotly summaries and city-only deck.gl payload
```

The pipeline combines all source files through the chosen quarter before deduplication. For duplicate IDs it retains the latest decision date, with the last source row as the deterministic tie-breaker. Cohort filters are then applied. This prevents an earlier certification from surviving a later withdrawn record in overlapping source files. The published manifest records the transformation version, source checksums, actual date ranges, sequential exclusions, mapping coverage and output checksum.

Publication is staged in a sibling directory and renamed only after Parquet and metadata are complete. Existing snapshots cannot be overwritten through the CLI. To revise a snapshot, build a new data root, validate it, and restart the app with `H1B_DATA_DIR` pointing to that root. This avoids serving a half-written refresh. The catalog is loaded at process startup.

## Query and session isolation

- Each query owns and closes its DuckDB connection. Connections and filter state are never shared across threads.
- Every user-supplied filter is bound as a SQL parameter. Dynamic SQL only assembles a bounded number of placeholder slots for city/employer lists.
- A frozen `Filters` value is the cache key. There is no module-level current user, current city or mutable shared dataframe.
- Browser session state contains selected city IDs; browser payloads contain city aggregates, top employers, wage-level counts and boxplot summaries. Full case tables are never serialized into Dash stores.
- A bounded LRU caches 32 aggregate results per process and 16 metadata results. The file path, modification time and size identify the snapshot. Cached results are treated as read-only.
- Metadata queries serve at most 60 employer suggestions. Ranking returns at most 10 employers. Outlier markers return at most 200 values per displayed group. City map payload size grows with cities rather than cases.

## Performance limits and extension path

DuckDB scans only needed Parquet columns. Files are sorted by geography/employer and compressed with Zstandard. Each query limits DuckDB to two threads and 512 MB, so one dashboard request does not take all machine resources. The current pipeline still reads each Excel source into memory using Calamine; Excel ingestion is an offline, single-machine step, not an unbounded streaming system.

For larger inputs, replace the source reader with batch ingestion into staged Parquet, retaining the same canonical columns and cohort tests. For multi-year datasets, partition cases by fiscal year (or independent snapshot ID) and query only the selected partition. Cumulative quarters overlap: never sum Q1/Q2/Q3 dashboard totals to obtain annual counts.

For more concurrent viewers, run multiple WSGI workers and expose `create_app().server` through a WSGI entry point. Start with a small worker count because each worker has its own cache and each concurrent query can use up to the DuckDB memory limit. Use a shared, versioned cache only after measured demand justifies it. Remote object storage or a warehouse can replace the repository while preserving the service contract. Health checks are available at `/healthz`.

The Dash development server is used locally. A public deployment additionally needs an appropriate WSGI server, resource limits and a reverse proxy. Deploy processed snapshots as read-only assets. No source refresh runs on a public request.

## Measurement invariants

- City selection affects detail charts, not the national map population or topline metrics.
- Employer and pay filters affect all views. Pay-filtered distributions are explicitly labeled.
- Map color and case-count domains use the baseline snapshot, so filtering does not silently rescale magnitudes. Camera zoom adjusts only display exaggeration and footprints, preserving every case-count ratio.
- National medians and boxplots are computed from cases, never averages of city medians.
- Wage-level shares include N/A and sum to 100% for every nonempty comparison group.
- Unlocated cases stay in national totals and city comparisons; coverage explains the map difference.
- Empty selections show an empty state. Invalid min/max inputs expose a validation message.

Add new tests at these boundaries when extending the data source, cohort or filtering semantics. Add new figures as pure builders and wire them in the UI; do not put SQL or file reads in figure functions.
