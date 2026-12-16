# H-1B Software Filings & Reported Wages

[Open the 2D map](https://april-48.github.io/H-1B-Software-Filings-and-Wages-in-3D/) · [Try the four-city comparison](https://april-48.github.io/H-1B-Software-Filings-and-Wages-in-3D/?compare=four)

**Do more H-1B filings mean more employers to choose from?**

As an international student looking for software jobs, I figured the cities with the most H-1B filings would give me the longest list of employers to research. Then I compared Seattle and New York. Seattle had more filings, but New York had almost four times as many distinct employer names.

For my Information Visualization final project, I built this dashboard to see who was filing in each city and what wages they reported. You can try it in your browser or [run it locally](#run-it-locally).

## Four-city comparison

The map starts with no cities selected. Click **Four-city comparison** to open the example from my report. With the default filters, the four cities account for **18,115 of the 111,508 filings** nationwide.

| Label | City | Filings | Median annual wage (lower bound) | Distinct employer names |
| :---: | --- | ---: | ---: | ---: |
| A | New York, NY | 5,087 | $177,786 | 1,183 |
| B | Seattle, WA | 6,378 | $167,000 | 297 |
| C | Austin, TX | 3,379 | $140,400 | 817 |
| D | San Francisco, CA | 3,271 | $200,000 | 734 |

1. **Hover over Austin (C)** on the map. The popup shows the filing count, median lower bound and number of employers. You can also use Tab to focus on a city label.
2. **Open Employers** and look at the second chart. The ten largest filers accounted for 80.3% of filings in Seattle and 35.0% in New York. That difference is easy to miss on the map.
3. **Switch to Pay** and compare Austin with San Francisco. Austin had just 108 more filings, but its median was $59,600 lower. Even the top of Austin’s box falls below the bottom of San Francisco’s.

To check the numbers, click **CSV** in **City counts**. I included [the export I used](examples/four_city_comparison.csv) so you can compare it with yours. I rounded the wages in the table to the nearest dollar.

## Run it locally

Start with **Python 3.12**. I included the processed data and map files so you can skip the data preparation steps. The first install needs internet access to download the Python packages.

If you downloaded the ZIP, unzip it and open a terminal in `H1B_Atlas`. If you cloned the repository, start in the folder that contains `requirements.txt`.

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

Open [http://127.0.0.1:8051/](http://127.0.0.1:8051/) and leave the terminal running. Press **Ctrl+C** to stop the app.

- If port 8051 is busy, add `--port 8052` to the last command and open [http://127.0.0.1:8052/](http://127.0.0.1:8052/).
- In VS Code, select the Python interpreter in `.venv`, then choose **Run and Debug → H-1B Explorer**.
- To use the map without downloading street tiles, open [offline mode](http://127.0.0.1:8051/?basemap=offline).

### Dependencies

[requirements.txt](requirements.txt) installs the project and the versions in [requirements.lock](requirements.lock). Use Python 3.12 for this setup because the pinned NumPy version requires at least 3.12.

I used Dash and Plotly for the dashboard, DuckDB to query the Parquet files, and pandas, PyArrow, python-calamine and Requests to prepare the data. The project includes deck.gl and MapLibre for the map. You’ll need a browser with WebGL2 to see it. The city list and charts still work without WebGL2.

## Exploring other cities

Click a state circle to see its cities. If several cities are close together, click the gray circle to zoom in. You can repeat this for smaller groups or use **← Back** to go up a level. If you already know the city, the search box is quicker.

When you pick a city, the map zooms back out so you can choose another one. You can compare up to four at a time. **Fit cities** brings them into view, **Clear cities** removes the selection, and **Reset** clears the filters too.

I used the same A–D labels on the map and scatterplot so you can follow a city even when the colors look similar. Each letter appears in black or white depending on the background. You can switch tabs without losing your selection.

| Tab | What to look for |
| --- | --- |
| **Cities** | Each dot represents a city. The dotted lines show median filing count and median pay across cities that meet the **Minimum cases** cutoff (100 by default). Each city counts once. Click a dot to add or remove a city. |
| **Employers** | The first chart ranks employers across all selected cities. The second ranks them separately within each city. Click a bar, then **Filter this employer** to focus on one employer. |
| **Pay** | The box shows the middle 50% of reported lower bounds. **Full range with extremes** includes the highest and lowest values on the axis. I plot up to 200 outlier dots per city but use every matching filing for the statistics. |
| **Wage levels** | Gray means the level was missing or unrecognized. Try **Known levels only** to see how excluding those cases changes the percentages. |

### Why I start in 2D

During my demo, someone asked what the width of the 3D columns meant. I also noticed that tall columns could hide nearby cities. I made 2D the starting view after that feedback. Circle area shows the number of mapped filings, and color shows the median annual wage lower bound.

I kept 3D for exploring smaller areas. Try **Greater Seattle** and rotate the map to see Seattle, Bellevue and Redmond. Only the height of each column represents the filing count. For a close comparison, open **City counts**. Bellevue and Redmond look almost equal in 3D, but Bellevue had 161 more filings.

## Where the data came from

The FY2026 Q3 spreadsheet only covered April through June. To include decisions from **October 1, 2025 through June 30, 2026**, I combined the [U.S. Department of Labor’s Q1, Q2 and Q3 disclosure files](https://www.dol.gov/agencies/eta/foreign-labor/performance).

I counted each Labor Condition Application (LCA) once using its case number and first worksite. I kept certified, full-time H-1B filings for software developers (SOC 15-1252) with a positive annual wage. That left **111,508 filings** across **3,231 city and state combinations** and **13,727 employer names**.

- **Filings.** One filing doesn’t tell us how many people were hired or how many visas were approved. The data also can’t tell us which jobs are open now.
- **Employer names.** I cleaned up capitalization and spacing. A company can file under several legal names, so the employer count can include multiple entities from the same parent company.
- **Wages.** I used the lower end of the reported annual wage range (`WAGE_RATE_OF_PAY_FROM`). Only 35,744 filings (32.1%) had both endpoints. **Advanced analysis** lets you compare the lower bound, midpoint and upper bound using those same filings. These numbers don’t measure total compensation or account for differences in living costs.
- **Locations.** I could map 106,154 filings (95.2%) to 2,280 places. I kept the other 5,354 in the totals and charts. That’s why the numbers on the map can be lower than the numbers in a comparison.

The [data manifest](data/geocoded/fy2026-q3/manifest.json) lists the source files, dates, row counts and checksums. I also used the [DOL record layout](https://www.dol.gov/sites/dolgov/files/ETA/oflc/pdfs/FY26Q3/LCA_Record_Layout_FY2026_Q3.pdf) and the [Census Gazetteer](https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html). My [demo notes](docs/reviewer-response.md) cover the feedback I received and the comparisons I tried afterward.

## How the project works

The local app uses DuckDB to query [the included data](data/geocoded/fy2026-q3/). For GitHub Pages, I exported a smaller copy of the data without case IDs and wrote the filtering and chart calculations in JavaScript so the site runs in the browser.

| Folder | What’s inside |
| --- | --- |
| [src/h1b_explorer/data](src/h1b_explorer/data/) | Downloading, cleaning, matching cities and querying filings |
| [src/h1b_explorer/visualization](src/h1b_explorer/visualization/) | Chart definitions, map data and color choices |
| [src/h1b_explorer/web](src/h1b_explorer/web/) and [assets](src/h1b_explorer/assets/) | Dash layout, callbacks, map controls and styles |
| [pages](pages/) and [scripts](scripts/) | Browser calculations, site export and checks |
| [tests](tests/) | Python and JavaScript tests |

For more detail, see my [notes on the architecture and design choices](docs/architecture.md). You can skip the sections below if you just want to use the dashboard.

<details>
<summary>Map settings and location details</summary>

Open **Map settings** above the zoom controls to change regions, opacity or the basemap. The first view covers the contiguous U.S. You can also choose Alaska, Hawaii or Puerto Rico.

- **Auto** loads [OpenFreeMap](https://openfreemap.org/quick_start/) streets at zoom 6 when online. Use `?basemap=streets` to show streets from the start or `?basemap=offline` to skip them. The local app also accepts a custom MapLibre style through `H1B_MAP_STYLE_URL`.
- Gray groups show combined filing counts. Within a group, the size key adjusts to the largest filtered city. The pay scale stays fixed at the 5th and 95th percentiles of the original city medians. Values beyond either end share the endpoint color.
- I matched city and state names using [aliases](config/city_aliases.csv) and [county information](config/city_place_overrides.csv). In Mountain View, CA, that resolved 2,599 of 2,603 filings. Four remained unmapped. Run `python scripts/check_geography_revision.py` to reproduce [the comparison](data/geography-audits/fy2026-q3.json).
- San Francisco’s Census point fell offshore, so I used the [GeoNames city point](https://www.geonames.org/5391959/san-francisco.html) to display it. The original records are unchanged.

</details>

<details>
<summary>Rebuild the data or add a quarter</summary>

Run these commands from the project folder with the virtual environment active. The last line uses macOS or Linux shell syntax.

```sh
h1b-explorer download --dataset fy2026-q3
h1b-explorer prepare --dataset fy2026-q3 --output data/rebuilt/fy2026-q3
H1B_DATA_DIR=data/rebuilt h1b-explorer serve
```

The preparation script won’t overwrite an existing dataset. For example, here’s how to add Q4 once the files are available.

```sh
h1b-explorer download --dataset fy2026-q4
h1b-explorer prepare --dataset fy2026-q4
h1b-explorer serve
```

The app looks in `data/geocoded`, then `data/enriched`, then `data/processed`. Set `H1B_DATA_DIR` to choose another folder or `H1B_DATASET` to choose the initial dataset. Use `h1b-explorer inspect` to list the available datasets and `h1b-explorer prepare --help` for custom source files.

</details>

<details>
<summary>Run the tests</summary>

The Python setup includes pytest and Ruff. The JavaScript tests need Node.js 18 or newer. With the virtual environment active, run the following from the project folder.

```sh
python -m pytest -q
python -m ruff check src tests
node --test tests/js/*.test.cjs
```

The Python tests use temporary sample data. The dashboard uses the included filings. To check which dataset a running app has loaded, visit [the health endpoint](http://127.0.0.1:8051/healthz).

For an optional browser check, install Playwright with `python -m pip install playwright`. With Chrome installed and the app running on port 8051, run `python scripts/check_browser.py` in a second terminal. This check uses the offline map and saves screenshots in `artifacts/`.

</details>

<details>
<summary>Preview or publish the GitHub Pages version</summary>

```sh
python scripts/export_pages.py dist/site --prefix /
python -m http.server 8564 --bind 127.0.0.1 --directory dist/site
```

Open [the local preview](http://127.0.0.1:8564/) or [the four-city example](http://127.0.0.1:8564/?compare=four). Run `node pages/verify.cjs dist/site` in a second terminal to check the totals, filters, charts and CSV export.

For the public site, run `python scripts/export_pages.py dist/pages` and publish the contents of `dist/pages`, including `.nojekyll`, to the root of the `gh-pages` branch. The source code lives on `main`.

</details>
