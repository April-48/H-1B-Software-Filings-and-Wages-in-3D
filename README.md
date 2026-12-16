# H-1B Software Filings & Reported Wages

[Open the interactive 2D map](https://april-48.github.io/H-1B-Software-Filings-and-Wages-in-3D/) · [Compare New York, Seattle, Austin and San Francisco](https://april-48.github.io/H-1B-Software-Filings-and-Wages-in-3D/?compare=four)

Both links work in a modern browser without a login or local setup. The first starts with no cities selected. The second opens the four cities used in the report. Choose **Reset** to return to the national overview.

A Python/Dash explorer for comparing historical H-1B software developer LCA filings and reported annual wages across US cities and employers.

The default view is a **2D proportional-symbol map** on neutral U.S. geography; 3D columns are optional. The real FY2026 Q3 cumulative snapshot, map engine and application run locally without source downloads, tokens or a database. Street detail loads automatically at zoom 6+ when online. Map settings offers Auto, Always streets (`?basemap=streets`) and Offline (`?basemap=offline`); unrelated place/country labels are suppressed.

The active snapshot contains **111,508 eligible cases**, **13,727 standardized employer names**, and **3,231 city/state labels**. **106,154 cases (95.2%)** are mapped to **2,280 Census places**; **5,354 unmatched cases** remain in totals and comparisons. The geography revision is recorded in `data/geocoded/fy2026-q3/manifest.json`; the original and wage-enriched snapshots remain preserved.

## Quick start for the local Python app

Open the project folder containing `requirements.txt`, `requirements.lock` and `pyproject.toml`. If you downloaded the ZIP, extract it first and open **H1B_Atlas**. Run the commands below from that folder.

Use **Python 3.12** for the pinned installation. The locked version of NumPy requires Python 3.12 or newer. The first installation needs internet access to download Python packages unless they are already cached. The processed data and map assets are included.

### macOS or Linux

```sh
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
h1b-explorer serve
```

### Windows PowerShell

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m h1b_explorer serve
```

Open [http://127.0.0.1:8051/](http://127.0.0.1:8051/). The first view shows a 2D national map with no cities selected. Use [offline mode](http://127.0.0.1:8051/?basemap=offline) to skip online street tiles. Press Ctrl+C in the terminal to stop the server. If port 8051 is occupied, append `--port 8052` to the serve command and open [http://127.0.0.1:8052/](http://127.0.0.1:8052/).

**VS Code.** After installing the dependencies, select the Python interpreter inside `.venv` and choose **Run and Debug → H-1B Explorer**. The launch configuration uses the project folder as the working directory.

### Dependencies and included data

- Dash and Plotly power the interface and charts. DuckDB queries the included Parquet files. pandas, PyArrow, python-calamine and Requests support data preparation.
- `requirements.txt` loads the pinned packages from `requirements.lock` and installs the local project in editable mode. Keep the project folder and its data together after installation.
- The map uses bundled deck.gl and MapLibre assets. Use a browser with WebGL2 for the map. The city list and charts remain available without WebGL2. Node.js is only needed for JavaScript tests.
- The app opens `data/geocoded/fy2026-q3/cases.parquet` automatically. [The manifest](data/geocoded/fy2026-q3/manifest.json) lists the original quarterly spreadsheets and Census file with their download URLs and checksums. The raw files are only needed for an optional rebuild.

## Example usage

### Four-city comparison

1. Click **Reset**, then **Four-city comparison** above the map. Keep **All employers** and **Any annual pay** selected.
2. Check that the 2D map shows four labels (A–D). The comparison panel should show **18,115 cases** across the four cities. National totals still cover all **111,508 cases**.
3. Open **Cities** to compare filing counts, then **Pay** to see how the wage distributions differ. **Employers** and **Wage levels** keep the same four cities selected.

| Map label | City | Filings | Median annual pay, lower bound | Distinct employer names |
| :---: | --- | ---: | ---: | ---: |
| A | New York, NY | 5,087 | $177,786 | 1,183 |
| B | Seattle, WA | 6,378 | $167,000 | 297 |
| C | Austin, TX | 3,379 | $140,400 | 817 |
| D | San Francisco, CA | 3,271 | $200,000 | 734 |

Seattle has the most filings, while San Francisco has the highest median. Austin has 108 more filings than San Francisco, yet its median is $59,600 lower.

Choose **CSV** in the city counts panel to reproduce [four_city_comparison.csv](examples/four_city_comparison.csv). The table rounds pay to the nearest dollar. The CSV retains the original values.

### NYC vs Seattle

Select **NYC vs Seattle** and open **Employers**. Seattle has 6,378 filings across 297 employer names. New York has 5,087 filings across 1,183 names. The ten largest employers account for 80.3% of Seattle filings and 35.0% of New York filings. Click **Reset** to return to the national map.

## Explore

The map and comparison panel share one city selection. Use **Cities** for the scatterplot, **Employers** for rankings and concentration, **Pay** for boxplots, and **Wage levels** for the heatmap. On narrow screens the tabs sit below the map. Use the arrow keys, Home or End to switch tabs without changing filters. **Advanced analysis** opens the wage range comparison. **Reset** returns to Cities and collapses the extra analysis.

1. **Start with the state overview.** Area shows mapped filing volume. Color shows the median annual wage lower bound across those individual records. The opening camera covers the contiguous U.S. Open **Map settings** above the zoom and 2D/3D controls to change regions, adjust opacity, or choose a basemap. The region list includes Alaska, Hawaii and Puerto Rico. Nationwide totals include every eligible filing, including unresolved locations.
2. **Choose a state circle** to zoom and list its mapped cities. Gray circles show combined filing counts. Click a circle to zoom in and see only that group's members. Click a smaller group to narrow the list further, or use **← Back** to return one level. The list also works for cities with overlapping positions. Inside a gray group, **City filings · group scale** sizes circles relative to the largest filtered city in that group. Read the updated key when comparing groups. Thin rings help locate very small dots. Pay colors keep the same national scale.
3. **Compare up to four cities.** Search the list, click a scatterplot point, use a leading-city row or open **Discover cities · rankings**. Adding a city returns to the U.S. overview with your filters intact. Diamonds and lettered labels identify visible selected cities. Hover over a diamond or label, or Tab to a label, to see the city’s filing count, median annual wage lower bound and employer count under the current filters. Press Esc to dismiss the preview. Click a city label to zoom in or a state circle to keep exploring. Presets open their own comparison views. The city list includes unmapped places. Click × to remove a city. **Fit cities** frames the mapped selections. **U.S.** restores the state overview and keeps your cities. **Clear cities** removes the comparison. **Reset** also clears data filters.
4. **Test the pay relationship.** The scatterplot initially shows cities with at least 100 cases. Match selected cities to the map using the letters A–D. Each letter uses black or white text for contrast against its marker. Dotted references are medians across eligible cities, each weighted equally. Selected cities below the threshold stay visible when they have records and do not enter those reference values. Lower the threshold to explore smaller samples. Changing it leaves the other views untouched.
5. **Explore in 3D.** Try Bay Area, Greater Seattle or New York area for an illustrative set of cities. These are presets, not metropolitan boundaries. Column height is linear in mapped case count. Width is constant within a view. Use **City counts** for a zero-based comparison in either mode, including fullscreen. **Fit cities** frames the selection. **Other cities** restores geographic context. Drag to pan, double-click to zoom or enable wheel zoom.
6. **Compare employers.** The ranking uses a single top-ten list across all active cities. The concentration chart independently ranks legal names within each city, showing the largest, ranks 2–5, ranks 6–10 and the remaining employers by share or count. Amazon entities remain separate. The concentration chart pauses under a single-employer filter. Click a ranking bar to pin details, then use **Filter this employer** to change the cohort.
7. **Check wage quality.** Boxes use all matching annual lower bounds. The focused axis uses shared whiskers, and full range retains extremes. The chart draws at most 200 outlier dots per group. Wage-level shares use a white-to-purple scale, with N/A in gray. **Known levels only** excludes N/A from the denominator. The source does not establish why a level is missing.
8. **Check sensitivity.** Compare the full-sample lower median with the paired lower median to isolate the change in sample. Compare the paired lower, midpoint and upper medians on the same filings. The table displays coverage and exact values in selection order. Midpoints are calculated per filing. No incomplete range is imputed.
9. **Export CSV** from the count panel for city totals, mapping coverage, wage statistics, employer counts and concentration, active filters, period, sources and checksum. Top-ten shares use fractions from 0 to 1. Concentration fields are blank under a single-employer filter.

**Pay range coverage.** Only 14.3% of Seattle filings and 25.7% of New York filings have complete pay ranges. See [the measured comparison](docs/reviewer-response.md) for the sample and endpoint effects.

The wage-enriched snapshot in `data/enriched/fy2026-q3` adds upper endpoints from the same checksum-verified quarterly files. Only **35,744 cases (32.1%)** have valid upper endpoints; missing bounds are not imputed. The geography revision in `data/geocoded/fy2026-q3` retains all 111,508 case IDs and non-geographic values, adding disclosed worksite counties and a reviewed Census-place resolution. The app prefers `data/geocoded`, then `data/enriched`, then `data/processed`; `H1B_DATA_DIR` overrides this choice. Upper endpoints and county fields remain optional for older snapshots.

Mountain View, CA collides with a same-name CDP in the Census place reference. The pipeline resolves **2,599 of 2,603** cases explicitly reporting Santa Clara County to Census place **0649670**. Four cases reporting other counties remain unlocated. Map marks show the located subset, while comparisons retain all cases. Selected-city notes and CSV show mapped/unmapped counts. The reviewed rule is in `config/city_place_overrides.csv`. Run `python scripts/check_geography_revision.py` to compare the snapshots and write the audit to `data/geography-audits/fy2026-q3.json`.

The 2025 Census reference point for San Francisco, CA (0667000) falls offshore. The map uses the [GeoNames city point](https://www.geonames.org/5391959/san-francisco.html) at 37.77493, −122.41942 for this city in both 2D and 3D. This display adjustment leaves the case records, coverage and the separate city of South San Francisco unchanged.

[Reviewer response, measured findings, related work and demo sequence](docs/reviewer-response.md) explains the revision and remaining limits.

## Source and measurement

The cohort is **Certified**, **full-time**, **H-1B**, **SOC 15-1252**, with **yearly**, finite positive pay. `Certified-Withdrawn`, other visa classes and hourly/nonannual rates are excluded. One observation is one distinct `CASE_NUMBER`, attributed to the **first worksite**. Wages use `WAGE_RATE_OF_PAY_FROM`, not the range midpoint, prevailing wage, or total compensation.

Important source finding: the current FY2026 Q3 download contains **April–June decisions only**. To cover the abstract's cumulative **October 1, 2025–June 30, 2026** period, the pipeline combines the Q1, Q2 and Q3 files and deduplicates case numbers. Each file's actual dates, row counts and SHA-256 hashes are recorded in the manifest. The pipeline refuses to publish a cumulative snapshot missing an entire expected fiscal quarter.

- [DOL disclosure directory](https://www.dol.gov/agencies/eta/foreign-labor/performance)
- [FY2026 Q3 record layout](https://www.dol.gov/sites/dolgov/files/ETA/oflc/pdfs/FY26Q3/LCA_Record_Layout_FY2026_Q3.pdf)
- [Census Gazetteer files](https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html)

LCA counts are not visa approvals, individual workers or currently available jobs. This cohort includes filings for new employment and other employment situations; it is not a new-graduate-only population. LCA wage levels are not used to estimate lottery probabilities. City comparisons reflect the mix of employers and roles in the filings and are not cost-of-living-adjusted wage premiums.

N/A remains in the default denominator; the optional known-only view explicitly excludes it. City/state names use exact Census matches after aliases in `config/city_aliases.csv`. Specific ambiguities can be resolved only by a reviewed city/state/worksite-county/GEOID rule in `config/city_place_overrides.csv`; other unresolved records stay in totals and charts but are omitted from the map. Each snapshot ships an unmatched-place list. Small samples (`n < 10`) are flagged rather than removed. Employer normalization changes capitalization/whitespace only; related legal entities are not automatically combined.

Map colors saturate at the baseline city-median 5th and 95th percentiles. Chart details use one floating window in place of Plotly's multiple labels. Its placement protects the selected marks, while other data remain visible in a lighter color. The map toolbar and inspector occupy reserved rows outside the WebGL canvas. Boxplot statistics use every matching case; outlier dots are bounded to the 100 lowest and 100 highest outliers per group. The focused axis uses the shared whisker range; switch to Full range to inspect extreme values. Extrema are retained, and no valid high wages are removed from the cohort. Extreme disclosed wages can reflect source errors.

## Project structure

```text
src/h1b_explorer/
  config.py               Dataset periods and runtime settings
  domain.py               Immutable filter contract and selection rules
  cli.py                  Download / prepare / inspect / serve commands
  data/
    download.py           Explicit source downloads
    geography.py          Exact city/state matching and audited aliases
    prepare.py            Cohort, deduplication, lineage, immutable publication
    repository.py         Parameterized DuckDB queries over Parquet
  services.py             Application boundary used by the UI
  visualization/
    palette.py            Shared series colors, numeric scale and interaction colors
    city_comparison.py    Exact city counts and differences, independent of the camera
    figures.py            Pure Plotly figure builders
    insights.py           Scoped findings from the same case aggregates
    comparisons.py        Cross-city scatter, concentration bands and comparison headlines
    map.py                Mapped state and city aggregates with stable salary colors
  web/
    app.py                App factory and health endpoint
    layout.py             Page composition
    callbacks.py          UI adapters and orchestration
    discovery.py          City discovery and ranking controls
  assets/
    basemap.js            Vector streets, offline fallback and adaptive column sizing
    overview.js           State anchors, priority labels and count legend
    map-layout.js         Screen-space city grouping and collision-aware callouts
    map-picker.js         Permanent city list, full-catalog search and selected chips
    city-ranking.js       City ranking interactions
    camera-controls.js    Local rotation, tilt, zoom and drag controls
    analysis-tabs.js      Keyboard navigation, view switching and chart sizing
    chart-interactions.js Local highlighting and collision-aware floating details
    explorer-map.js       deck.gl adapter and map-to-Dash events
    map-surface.js        On-map tools, fullscreen lifecycle and keyboard access
    style.css             Responsive page styles
    geo/                  Locally served state boundaries
    vendor/               Pinned, locally served map engine and notices
config/city_aliases.csv   Reviewed place-name transformations
config/city_place_overrides.csv Reviewed county-qualified Census places
data/processed/           Preserved original snapshots
data/enriched/            Same cases with optional upper wage endpoints and audited manifests
data/geocoded/            Rebuilt geography with disclosed counties and reviewed references
data/geography-audits/    Reconciliation against the preserved wage-enriched snapshot
examples/four_city_comparison.csv  Unfiltered export for the four-city preset
tests/                    Cohort, geography, queries, state and app tests
docs/architecture.md      Boundaries, performance and extension guidance
```

## Rebuild or add a quarter

```sh
h1b-explorer download --dataset fy2026-q3
h1b-explorer prepare --dataset fy2026-q3 --output data/rebuilt/fy2026-q3
H1B_DATA_DIR=data/rebuilt h1b-explorer serve
```

Snapshots are immutable: preparation refuses to overwrite an existing published directory. To add Q4 alongside Q3:

```sh
h1b-explorer download --dataset fy2026-q4
h1b-explorer prepare --dataset fy2026-q4
h1b-explorer serve
```

Restart the server to discover the new manifest; it appears in the dataset selector without a layout change. For customized source locations, repeat `--source path/to/file.xlsx` for each input. CSV inputs with the official columns are also accepted. See `h1b-explorer prepare --help`.

Environment settings: `H1B_DATA_DIR` selects the processed snapshot root, and `H1B_DATASET` chooses the initial snapshot ID. `h1b-explorer inspect` prints the manifests. `/healthz` reports loaded dataset IDs and returns 503 when data is missing.

The optional vector basemap is [OpenFreeMap Positron](https://openfreemap.org/quick_start/), rendered by locally vendored MapLibre GL JS 4.7.1. Only the style, visible vector tiles, fonts and sprites need internet access. MapLibre uses browser caching and a bounded 96-tile cache per source; there is no prefetch or offline tile archive. Attribution to OpenFreeMap, OpenMapTiles and OpenStreetMap is displayed on the map. Configure another compatible MapLibre style or your own tile infrastructure with `H1B_MAP_STYLE_URL`, then restart the server. The basemap adapter owns online/offline readiness and failure status; the map adapter owns the camera and data layers. The local state geometry and aggregated city columns remain usable when the provider fails or is disabled. `?basemap=offline` uses an empty style with no remote sources, glyphs or sprites. Provider docs: [OpenFreeMap](https://openfreemap.org/).

## Build the GitHub Pages edition

The public site uses the same Dash layout, map and data snapshot as the local app. The browser downloads a compact snapshot once and runs the filters, summaries and chart calculations in JavaScript. The export omits case IDs. The local app runs its queries in DuckDB.

After installing the Python dependencies above, run these commands from the project root to preview the browser edition at [http://127.0.0.1:8564/](http://127.0.0.1:8564/). Use a free port if needed.

```bash
python scripts/export_pages.py dist/site --prefix /
python -m http.server 8564 --bind 127.0.0.1 --directory dist/site
```

Add `?compare=four` to the preview URL to test the report link. To check the chart data and CSV against the published example, run `node pages/verify.cjs dist/site` in another terminal with Node.js 22.

For a release, run `python scripts/export_pages.py dist/pages` with the default project prefix. Publish the contents of that directory, including `.nojekyll`, at the root of the `gh-pages` branch. The source lives on `main`. Rebuild and publish after changing the data or the dashboard.

## Checks

The pinned install includes pytest and Ruff. Activate the virtual environment before running the following commands. The last command uses Node.js 18 or newer.

```sh
pytest -q
ruff check src tests
node --test tests/js/*.test.cjs
```

Unit tests use synthetic, temporary fixtures. The running app never substitutes synthetic records for missing data. The CI workflow tests Python 3.11 and 3.12 with dependencies resolved from `pyproject.toml` via `pip install -e '.[dev]'`. Use Python 3.12 to reproduce the pinned environment in this submission.

For an optional real-browser check, run `python -m pip install playwright`, have Google Chrome available, start the server, and run `python scripts/check_browser.py`. It checks rotation and tilt controls, real mouse-drag rotation, map picking, two-city comparison, employer bar selection, reset, extreme-pay display, empty/error states, local-only asset requests and mobile overflow. The automated check explicitly uses offline mode and never requests public map tiles. Check online street detail interactively in a visible browser. It targets the included snapshot; screenshots are saved to ignored `artifacts/`.
