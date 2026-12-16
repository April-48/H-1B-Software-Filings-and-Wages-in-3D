# Architecture and scaling

## State, city and employer comparisons

The 2D opening view groups mapped cases by state in DuckDB. The pay median uses case records directly. A state mark uses a fixed approximate label anchor. Its area encodes the mapped count relative to the largest unfiltered state, with no minimum radius. The size key uses the same radius calculation. Color uses the existing city-based pay domain, including its saturation limits. Clicking a state drills down to its mapped members. City geometry appears at zoom 4.8 and above, in 3D, and when focusing a comparison.

The scatterplot uses the full filtered city catalog, including unmatched locations. Reference lines use the median count and median of city medians among cities meeting the displayed minimum. Each eligible city has equal weight for these two descriptive references. The chart does not estimate the national median from these points.

The city selection store is the sole source of A–D order. Presets carry a one-time camera command so a subsequent filter edit preserves the manually chosen orientation. Chart-only controls update just the relevant figures and notes. Concentration resets the legal-entity rank inside each city, ordering equal counts by name. The employer ranking still uses one shared list. The two calculations answer different questions.

## Boundaries

The dependency direction is `web → service → repository`, with `visualization` consuming plain aggregated results. `config` and `domain` do not import Dash. Source ingestion is invoked through the CLI and is never part of a page callback or module import.

The first implementation uses a modular monolith: one deployable Python service with explicit internal boundaries. It does not require microservices, a queue or a persistent relational database for a fiscal disclosure snapshot. The data/repository boundary can later move behind an API without rewriting figure definitions or cohort rules.

The map uses a thin deck.gl browser adapter rather than an embedded pydeck HTML iframe. The adapter receives state and city aggregates, renders the layers and emits a city ID to Dash using `dash_clientside.set_props`. It owns camera state, not analytical filtering. Python remains responsible for the cohort, queries, quantiles, ranking and salary-color mapping.

`camera-controls.js` owns the native rotation/tilt inputs, zoom buttons and drag-mode buttons. A controlled view state in `explorer-map.js` synchronizes gestures and controls locally, including continuous 360° bearing, 0–80° pitch and zoom through level 18. Camera gestures do not call Python or rerun data queries. Camera state survives data-filter updates; explicit presets and reset actions restore the view. Column display sizes adapt to camera zoom, while elevations remain proportional to case counts on the dataset's fixed baseline.

`basemap.js` isolates the optional online MapLibre vector basemap from the data and local state geometry. The pinned MapLibre engine is served locally, with a bounded 96-tile cache per source. The online style, visible tiles, fonts and sprites come from the configured provider. Labels face the screen at a 3D tilt. Offline mode uses an empty style with no remote sources; failed loading retains the local state map and analytical views.

`map-surface.js` owns button-driven fullscreen entry/exit, an embedded-browser window fallback and focus recovery. Double-clicks remain available to deck.gl's pointer-anchored zoom controller in both normal and fullscreen views; interactive controls and attribution links are excluded from the gesture hook. City picks wait 650 ms so a double-click can cancel its pending picks without changing the analytical selection. Its toolbar and the map inspector occupy reserved grid rows outside the canvas, including fullscreen. The city browser, rankings, scatterplot and map all update one ordered selection, initially empty. Detailed camera settings are progressively disclosed under Map settings.

`chart-interactions.js` owns transient hover and pinned visual focus. Plotly metadata contains only bounded chart aggregates. Restyling changes marker opacity or heatmap cell colors without filtering cases or changing axes. One floating detail window replaces native tooltip labels. A pure placement function fits the window into free viewport space beside, above or below the selected marks, with a gap; it can reduce the card's size and scroll its content instead of clamping it across those marks. Bar and box exclusions use clipped SVG bounds; heatmap exclusions use the cell's shared category coordinates. Scroll, resize and relayout recompute placement; offscreen selections hide the window. Explicit employer filtering is a separate button; simple bar clicks only highlight. Controls support clearing and keyboard selection, and reset clears local focus. A heatmap uses at most twenty sparse cell traces with common coordinates and a fixed 0–100 scale so cells can fade independently while numeric labels remain readable.

`visualization/insights.py` derives descriptive findings from the same query aggregates as the charts. Geographic concentration uses located cases, employer concentration uses the current comparison's detail cases, and pay comparisons use case-level medians. Notes state their scopes and flag small samples; they do not infer causation or current vacancies. No additional data scan is required.

`visualization/palette.py` separates semantic roles: four categorical colors identify cities, an ordered Viridis scale encodes median disclosed pay, and a sequential white-to-purple scale encodes wage-level shares. N/A is neutral gray. City identity is also carried by labels, bar patterns and outlier symbols. Known-only heatmaps rebuild percentages from known-level counts and label the new denominator; missing levels are never recoded as low wages.

The city-level deck.gl layer is a 2D proportional-symbol map. The default radius equals 18 × sqrt(city cases / baseline maximum cases), multiplied by one shared responsive factor from 0.45 to 1. Opening a gray group switches to 18 × sqrt(city cases / largest city count in the filtered group). All members contribute to this scale even when panning puts some outside the viewport. The size legend uses the same function and displays the actual counts when the group has up to three distinct values. Circle area stays proportional to case count. Thin hollow locator rings identify unselected marks with radii below 3.5 pixels. A transparent picking layer gives small cities a 24-pixel hit diameter below the visible marks. Optional 3D columns have a common radius and linear heights. The national basemap is local and neutral. Auto detail loads online streets at zoom 6+, while explicit offline mode never requests remote map resources.

The map keeps state browsing independent of the ordered selection. Each confirmed manual addition returns to the national overview, regardless of its source. Explicit comparison presets retain their chosen cameras. The overview draws fixed-size diamonds and lettered city names over the state totals. The SVG layer lets pointer events reach the underlying state circles. Each label button zooms to the named city. Label placement reserves room for state circles, then places state totals around the selected names and their leader lines. During regional browsing, a selected city in a group keeps its label connected to the edge of that group. This keeps the count readable and the membership stable. **Fit cities** frames the selected cities, and **U.S.** resumes browsing with those cities still selected. Resize and fullscreen preserve the active mode.

`map-layout.js` groups touching background cities in screen space and calculates collision-aware callout positions. Group badges show abbreviated filing totals. Hover reveals exact counts and member cities. They never estimate group pay. Group anchors are case-weighted projected centroids, not worksite locations. `map-picker.js` renders a permanent city list beside the canvas (above it on narrow screens), never a popup. It consumes the full filtered `city-catalog`, including unlocated places, and retains zero-case selected cities from comparison metadata. Entire rows toggle selection; selected A–D chips stay pinned above search and offer remove/location actions. Search covers the whole catalog even after a group narrows the list, and selecting a row clears search and group scope. The existing city-toggle callback remains the selection authority, and controls wait for refreshed state between actions. Four selected cities disable additions while removals remain available. Each group click saves the previous camera and zooms to the group's bounds. Only the group's member IDs can form child groups. Back restores the previous camera and list. All cities removes the group restriction. Group navigation leaves the comparison and chart filters intact. In the dedicated comparison view, selected cities stay ungrouped. The map uses the [GeoNames San Francisco point](https://www.geonames.org/5391959/san-francisco.html) for `CA|SAN FRANCISCO` because the 2025 Census reference point falls offshore. The override in `visualization/map.py` applies before clustering, camera fitting and rendering, leaving the cached query rows and snapshots unchanged. Only visible background points are rendered; all records remain in analytical totals.

`visualization/city_comparison.py` builds up to four directly labeled counts, including unlocated and zero-result cities. Shared zero-baseline bars remain independent of camera distance, tilt and height settings. CSV includes scope, provenance, N/A counts and range-sensitivity aggregates. Cells are quoted and spreadsheet-formula prefixes escaped.

Geography revisions preserve existing snapshots. The current `data/geocoded` snapshot adds the optional disclosed `worksite_county` field and `geography_method`. A reviewed city/state/county rule resolves Mountain View records in Santa Clara County to Census GEOID 0649670; other counties and missing qualifiers remain unresolved. Original exact matches are retained. `scripts/check_geography_revision.py` verifies case-key equality, unchanged non-geographic values and unchanged previously located points against `data/enriched`. The only 2,599 changed points belong to the reviewed rule. Mountain View comparisons retain 2,603 cases, while the map shows 2,599; map notices, selected chips and CSV disclose the four unlocated cases. Runtime lookup prefers geocoded, enriched, then original snapshots, unless `H1B_DATA_DIR` is explicit.

`data/prepare.py` retains an optional upper endpoint only when finite, positive and at least the lower endpoint. It records valid, unavailable and invalid endpoint counts without changing cohort membership. The enriched snapshot is a separate immutable publication. Repository connections supply null upper bounds for older Parquet schemas, preserving backwards compatibility. Sensitivity aggregates use a matched subset and compute each case's midpoint before taking the median; they never compare all-case lower medians with subset upper medians as though the populations matched.

The hybrid follows the course's common-scale comparison principle (Week 4, quantitative encoding and 3D hazards) and its coordinated 3D + 2D dashboard pattern (Week 8). Spatial columns support geographic exploration; the 2D count view supports exact comparison. Direct values and CSV address the hover-only accessibility limitation discussed in Week 6. Scientific sequential colors, redundant city cues and consistent semantics follow Week 3. These are scoped design choices for this dataset, rather than a requirement to implement every technique shown in the lectures.

The style URL is a runtime setting (`H1B_MAP_STYLE_URL`). No credentials, source refresh, bulk prefetch or offline tile archive are introduced. Automated browser checks use offline mode; online detail is verified in a visible browser. City points are explicitly distinguished from exact worksite addresses.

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
- Pay colors and the standard state and city size scales use the baseline snapshot. A drilled group uses its own explicitly labeled size scale, which updates with the filtered group counts. Compare exact counts across groups using the list or comparison view.
- National medians and boxplots are computed from cases, never averages of city medians.
- Wage-level shares include N/A and sum to 100% for every nonempty comparison group.
- Unlocated cases stay in national totals and city comparisons; coverage explains the map difference.
- Empty selections show an empty state. Invalid min/max inputs expose a validation message.

Add new tests at these boundaries when extending the data source, cohort or filtering semantics. Add new figures as pure builders and wire them in the UI; do not put SQL or file reads in figure functions.

## Course references and resulting design decisions

The following references are the user-supplied NYU course PDFs. Page numbers below are physical PDF pages, which sometimes differ from the printed slide number. They guide interface design; the disclosed LCA snapshot remains the source for application findings.

| Course reference | Relevant material | Application decision |
| --- | --- | --- |
| Week4_Visual_Encoding_Perception.pdf, pp. 44, 46, 50 | Visual hierarchy, occlusion, perspective and effective quantitative channels | Keep 3D as a geographic exploration view. Use directly labeled, zero-based 2D counts for precise comparison; expose Top down beside 3D. Column heights are explicitly described as filings rather than physical building heights. |
| Week 5-2D_Visualization.pdf, pp. 25-26, 53 | Sequential palettes and faithful geographic measurement | Retain the ordered Viridis segment and fixed salary domain. Label filing counts as counts; do not call them population-normalized demand or rates. City ranking adds an exact lookup view. |
| Week 6-TimeSeriesAccessibility.pdf, pp. 35, 39 | Redundant encodings, direct labels, insight titles, restrained animation | Preserve A–D labels, bar hatching and different outlier symbols. Ranking buttons and map controls are keyboard-operable. No decorative animation is needed for comparisons. |
| Week 7- Graph visualization.pdf, p. 44 | Linked selection across complementary views | Rankings, city rows, map and scatterplot feed the same A–D selection. A node-link diagram would not improve the current city-comparison tasks. |
| Week_8-3D_Urban_Visualization.pdf, pp. 6, 52 | Audience-specific clarity and explicit omissions | Show current-filter mapping coverage before the map, keep unlocated cities in rankings and comparisons, and distinguish representative city coordinates from exact worksites. |
| Week 9-Advanced-UrbanViz.pdf, p. 23 | Familiar overview, navigation and world-in-hand interaction | Keep explicit Move, Rotate, zoom and view controls. Make mouse-wheel zoom opt-in so normal page scrolling remains available. |
| Week 10-AIGC_ML_Visualization.pdf, p. 28 | Investigate rather than blindly remove outliers | Preserve extreme disclosed wages, show their source-error caveat, and retain focused/full-range inspection. No unsupported AI prediction or generated explanation is added. |
| Week_11-_Modern_Viz_story_images.pdf, pp. 18-21 | Task-driven pairing of 3D context and 2D precision | Keep geographic and exact comparison views coordinated. One-click examples lead from a question to a count/pay/employer comparison; findings are visible above the workspace. |
| InfoViz Week 12-Honest_and_Persuasive_Visualization.pdf, pp. 5, 28, 32 | Honest scope, visible uncertainty, restrained claims and clear takeaways | City choices use filtered counts; active data filters remain visible. Rank pay with an explicit sample threshold. Export scope, dates, definitions, sources and checksum with results. Findings remain descriptive and state their populations. |

Sample size, unknown location and disclosed-pay quality are explicit limits. The pay IQR is an observation-spread interval, not a confidence interval; no unsupported confidence interval is invented for the administrative snapshot. City medians remain unadjusted for employer mix, role mix and cost of living.

`city_catalog` is an aggregate over the same employer/pay-filtered temporary table as the headline metrics, including unlocated city/state labels. City selection does not narrow that catalog. `web/discovery.py` prepares choices and rankings without new SQL. Absent selected cities receive a visible zero count, while unrelated zero-result cities are not suggested. Invalid filter ranges retain the previous valid catalog, charts, scope labels and exports with a validation message.


## Reviewer-driven revision

The primary encoding was changed to 2D; no unique 3D analytical task is claimed. Optional 3D remains available for familiar geographic exploration. See [reviewer-response.md](reviewer-response.md) for the point-by-point response, actual endpoint sensitivity, missingness, related systems, reproduction and demo sequence.
