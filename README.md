# H-1B Software Filings and Wages in 3D

A Python/Dash explorer for comparing historical H-1B software developer LCA filings and reported annual wages across US cities and employers.

The app includes a real FY2026 Q3 cumulative processed snapshot. Raw Excel files are deliberately excluded from Git. The app, data and map engine run locally without source downloads, map tokens or a database server. Street detail uses a MapLibre vector basemap from OpenFreeMap: roads and labels are redrawn sharply at each zoom and display resolution. Uncheck **Vector streets (online)**, or open `http://127.0.0.1:8051/?basemap=offline`, to use the local state map without external requests.

This snapshot contains **111,508 eligible cases**, **13,727 standardized employer names**, and **3,231 city/state labels**. **103,555 cases (92.9%)** are mapped to **2,279 unambiguous Census places**; **7,953 unmatched cases** remain in totals and comparisons. These counts are recorded in `data/processed/fy2026-q3/manifest.json`.

## Run in VS Code

Open this repository folder, select its `.venv` Python interpreter, and use **Run and Debug → H-1B Explorer**. The included launch configuration starts the app on [localhost:8051](http://127.0.0.1:8051).

For a new environment, use Python 3.11 or 3.12 (tested on 3.12):

```sh
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
h1b-explorer serve
```

The CLI is also available as `python -m h1b_explorer`. The server binds to `127.0.0.1` by default. Use `--port` to choose another port. WebGL2 is required for the 3D map; the city selector and comparison charts remain available if WebGL is unavailable.

## Explore

- Open **Filter data** to search employers or set an annual pay range. **Compare cities** stays visible above the map. **Map settings** contains camera presets, height, opacity and detailed camera controls.
- **Read the current view** describes mapped-city concentration, the listed employers' share and either the interquartile pay interval or the difference between two city medians. These notes recompute from the filtered aggregates, label their populations and flag small samples.
- Browse the map: column height encodes unique cases; color encodes city median reported annual pay. Hover over a column or a selected ring for a floating information window with city name, exact LCA cases, median annual pay, employer count and small-sample flags. It avoids the complete hovered column, fits within the visible map and works in fullscreen. Moving away, dragging, scrolling or Escape dismisses it. Hover never changes City A/B or filters; the 2D comparison below the map stays fixed.
- Search **City A**, then **City B** above the map. The map and all comparison charts update automatically; clicking columns is an optional shortcut. The blue A and orange B match the map rings and chart series. Replace either city directly in its search box; duplicate choices are disabled. **Show both** frames the pair on the map, and **Zoom to City A/B** opens either city at street zoom. Clear × on B to keep A; clearing A moves the remaining city into A. **Clear both** or **Clear cities** removes the comparison and restores the national overview. Unselected cities fade without changing their values or heights. Selection rings have a dark outline, a white border and a thicker series-colored center; they face the screen and remain visible through surrounding columns at every tilt.
- The map's selection band contains **2D city comparison** bars with a shared zero baseline, directly labeled counts and a difference statement. Use these for precise comparisons between distant cities; map rotation, tilt and height exaggeration do not change them. They remain available in fullscreen and through keyboard city selection. **CSV** downloads the selected counts and median annual wage lower bounds. Unlocated city records remain in the comparison even when no map column is available.
- Compare the top 10 employers, wage boxplots and wage-level composition. Both cities share the same employer list and comparison axes.
- All four views share one palette from `visualization/palette.py`: blue and vermilion identify the first and second comparison cities; the map and heatmap share Viridis's blue–teal–gold segment for lower-to-higher values. This retains a monotonically increasing grayscale lightness while adding hue variation. Their legends retain separate units (USD and percent). The second city uses white diagonal hatching in comparison bars; outliers use circles versus diamonds. Highlighting keeps the selected colors and turns other marks the same neutral gray, preserving all values and fully opaque percentage labels. Clearing restores the original colors.
- Hover a chart mark for a floating detail window; click to keep it open and pin the highlight. The window automatically chooses a free side of the selected bars, box or heatmap cell, stays inside the viewport and follows scrolling/resizing. Other marks become lighter while keeping all cases and the same axes. Choose **None · show all**, **Clear**, × in the window, or Escape to remove the highlight. Search an employer or use **Filter this employer** in a pinned window to explicitly filter the dashboard.
- Enter optional minimum/maximum annual pay. The comparison label identifies pay-filtered distributions.
- Drag directly to move the map. Switch to **Rotate**, or hold Shift while dragging, to rotate through 360° and tilt. Rotation (0–360°) and tilt (0–80°) sliders provide keyboard-accessible camera control.
- Double-click the map to zoom in around the pointer and reveal more geographic detail. Double-clicking a column preserves the city selection; normal single clicks still select cities. **Fullscreen** expands the map panel; **Exit fullscreen** or Escape returns to the dashboard. Supporting browsers use native screen fullscreen; embedded browsers fall back to filling their preview window. The current location, city selection and filters are preserved.
- Scroll or use the map's persistent **+ / −** buttons to zoom up to street level, including in fullscreen. **Move / Rotate** switches the drag behavior, and **3D** restores a 55° tilt. Roads and street labels redraw as vectors; labels stay facing the screen at a 3D tilt.
- Use camera presets and the 0.3×–3× column-height control. Height stays linear in cases; the baseline is fixed across filters. Column display width and height adapt to camera zoom so close-up views remain readable. Hover details float beside the column; selected-city counts remain in the reserved comparison band below the map.
- Reset view restores the current geographic preset without clearing data filters. Reset returns the entire explorer to its national overview.

Topline metrics and the map reflect employer/pay filters. City selection changes the comparison charts and selected-city summaries, preserving map context. The map's salary domain and case-count ratios stay fixed within each dataset, including after employer/pay filters. Zoom and the column-height control adjust display size, not case counts. **Zoom to City A/B** centers that city's representative point at street zoom with 55° tilt; it is disabled for unlocated places or cities with no mapped cases under the current filters. Street-level columns keep a readable 15-map-pixel diameter and a common linear count scale; the largest baseline column is 150 map pixels tall before perspective. Labels give exact case counts. The local renderers use at least 2× pixel resolution. City columns use representative city points; street detail does not turn them into exact worksite addresses.

## Source and measurement

The cohort is **Certified**, **full-time**, **H-1B**, **SOC 15-1252**, with **yearly**, finite positive pay. `Certified-Withdrawn`, other visa classes and hourly/nonannual rates are excluded. One observation is one distinct `CASE_NUMBER`, attributed to the **first worksite**. Wages use `WAGE_RATE_OF_PAY_FROM`, not the range midpoint, prevailing wage, or total compensation.

Important source finding: the current FY2026 Q3 download contains **April–June decisions only**. To cover the abstract's cumulative **October 1, 2025–June 30, 2026** period, the pipeline combines the Q1, Q2 and Q3 files and deduplicates case numbers. Each file's actual dates, row counts and SHA-256 hashes are recorded in the manifest. The pipeline refuses to publish a cumulative snapshot missing an entire expected fiscal quarter.

- [DOL disclosure directory](https://www.dol.gov/agencies/eta/foreign-labor/performance)
- [FY2026 Q3 record layout](https://www.dol.gov/sites/dolgov/files/ETA/oflc/pdfs/FY26Q3/LCA_Record_Layout_FY2026_Q3.pdf)
- [Census Gazetteer files](https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html)

LCA counts are not visa approvals, individual workers or currently available jobs. This cohort includes filings for new employment and other employment situations; it is not a new-graduate-only population. LCA wage levels are not used to estimate lottery probabilities. City comparisons reflect the mix of employers and roles in the filings and are not cost-of-living-adjusted wage premiums.

N/A wage levels remain in percentage denominators. City/state names use exact Census matches after the explicit aliases in `config/city_aliases.csv`; unmatched or ambiguous places remain in totals and comparison charts but are omitted from the map. The unmatched-place list is shipped with each snapshot. Small samples (`n < 10`) are flagged rather than removed. Employer normalization changes capitalization/whitespace only; related legal entities are not automatically combined.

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
    map.py                City-only map payload and stable encoding
  web/
    app.py                App factory and health endpoint
    layout.py             Page composition
    callbacks.py          UI adapters and orchestration
  assets/
    basemap.js            Vector streets, offline fallback and adaptive column sizing
    camera-controls.js    Local rotation, tilt, zoom and drag controls
    chart-interactions.js Local highlighting and collision-aware floating details
    explorer-map.js       deck.gl adapter and map-to-Dash events
    map-surface.js        On-map tools, fullscreen lifecycle and keyboard access
    style.css             Responsive page styles
    geo/                  Locally served state boundaries
    vendor/               Pinned, locally served map engine and notices
config/city_aliases.csv   Reviewed place-name transformations
data/processed/           Versioned Parquet snapshots, manifests and QA lists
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

The default vector basemap is [OpenFreeMap Positron](https://openfreemap.org/quick_start/), rendered by locally vendored MapLibre GL JS 4.7.1. Only the style, visible vector tiles, fonts and sprites need internet access. MapLibre uses browser caching and a bounded 96-tile cache per source; there is no prefetch or offline tile archive. Attribution to OpenFreeMap, OpenMapTiles and OpenStreetMap is displayed on the map. Configure another compatible MapLibre style or your own tile infrastructure with `H1B_MAP_STYLE_URL`, then restart the server. The basemap adapter owns online/offline readiness and failure status; the map adapter owns the camera and data layers. The local state geometry and aggregated city columns remain usable when the provider fails or is disabled. `?basemap=offline` uses an empty style with no remote sources, glyphs or sprites. Provider docs: [OpenFreeMap](https://openfreemap.org/).

## Checks

```sh
pip install -e '.[dev]'
pytest -q
ruff check src tests
node --test tests/js/*.test.cjs
```

Tests use explicitly synthetic, temporary fixtures. The running app never substitutes synthetic records for missing data. CI runs the checks on Python 3.11 and 3.12.

For an optional real-browser check, install `playwright`, have Google Chrome available, start the server, and run `python scripts/check_browser.py`. It checks rotation and tilt controls, real mouse-drag rotation, map picking, two-city comparison, employer bar selection, reset, extreme-pay display, empty/error states, local-only asset requests and mobile overflow. The automated check explicitly uses offline mode and never requests public map tiles. Check online street detail interactively in a visible browser. It targets the included snapshot; screenshots are saved to ignored `artifacts/`.
