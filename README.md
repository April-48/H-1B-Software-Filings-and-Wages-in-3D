# H-1B Software Filings & Reported Wages

[Open the 2D map](https://april-48.github.io/H-1B-Software-Filings-and-Wages-in-3D/) · [Try the four-city comparison](https://april-48.github.io/H-1B-Software-Filings-and-Wages-in-3D/?compare=four)

**Do more H-1B filings mean more employers to choose from?**

As an international student looking for software jobs, I figured the cities with the most H-1B filings would give me the longest list of employers to research. Then I compared Seattle and New York. Seattle had more filings, but New York had almost four times as many distinct employer names.

For my Information Visualization final project, I built this dashboard to see who was filing in each city and what wages they reported. You can try it in your browser or [run it locally](#run-it-locally).

[Example usage](#example-usage) · [Run it locally](#run-it-locally) · [Exploration](#exploration) · [Data sources](#where-the-data-came-from)

## Example usage

The [four-city comparison](#four-city-comparison) follows the example in my report. I then focus on [New York and Seattle](#nyc-vs-seattle) to see which employers accounted for the difference. You can also try the same comparison with just one company and a pay range.

### Four-city comparison

1. Open the [national map](https://april-48.github.io/H-1B-Software-Filings-and-Wages-in-3D/). If you’ve already been exploring, click **Reset**. You should see the 2D map with **0 / 4** cities selected.
2. Click **Four-city comparison** above the map, or [open the example directly](https://april-48.github.io/H-1B-Software-Filings-and-Wages-in-3D/?compare=four). Leave the filters at **All employers** and **Any annual pay**.
3. Look for labels **A–D** on the map. The comparison covers **18,115 filings** across the four cities. The national total still shows **111,508**. It changes when you filter by employer or pay.

| Map label | City | Filings | Median annual wage (lower bound) | Distinct employer names |
| :---: | --- | ---: | ---: | ---: |
| A | New York, NY | 5,087 | $177,786 | 1,183 |
| B | Seattle, WA | 6,378 | $167,000 | 297 |
| C | Austin, TX | 3,379 | $140,400 | 817 |
| D | San Francisco, CA | 3,271 | $200,000 | 734 |

**Hover over Austin (C)** or use Tab to focus on its label. The popup in Figure 1b of my report shows 3,379 filings, a median annual lower bound of $140,400 and 817 employer names. Press Esc to close it.

I usually start with **Cities** and find the same four letters on the scatterplot. Of the four selected cities, Seattle (B) sits farthest to the right because it had the most filings. San Francisco (D) sits highest because it had the highest median pay.

What caught my eye was how close Austin and San Francisco were on the horizontal axis. Austin had just 108 more filings, but its median was $59,600 lower. Switch to **Pay** and look at the boxes. Even the top of Austin’s box ($163,550) falls below the bottom of San Francisco’s ($175,000).

Try **Employers** and **Wage levels** next. You’ll keep the same cities in the same order. To check the table, click **CSV** in **City counts** and compare your download with [four_city_comparison.csv](examples/four_city_comparison.csv). I rounded the wages in the table to the nearest dollar. The CSV keeps the original values.

### NYC vs Seattle

Click **NYC vs Seattle**, then open **Employers**. I wanted to know how Seattle could have more filings even though New York had almost four times as many employer names.

| City | Filings | Employer names | Filings from the city’s top 10 | Share of city filings |
| --- | ---: | ---: | ---: | ---: |
| New York | 5,087 | 1,183 | 1,779 | 35.0% |
| Seattle | 6,378 | 297 | 5,124 | 80.3% |

In the first chart, find **Amazon.com Services LLC**. It accounted for 2,760 filings in Seattle. That’s 43.3% of the city’s total, a larger share than New York’s ten largest filers combined.

Find **How concentrated are filings?** and switch from **Share** to **Cases**. Look at the last segment, **Others**. Outside the top ten, New York had 3,308 filings and Seattle had 1,254. If I’m looking for employers beyond the biggest names, this is the part I’d check first.

Click **Reset** to return to the national map, or try the same two cities with one employer below.

### Google · NYC vs Seattle

1. Click **Google · NYC vs Seattle**. The dashboard selects **GOOGLE LLC** and the two cities for you. You should see 366 filings in New York and 248 in Seattle, or 614 altogether.
2. Open **Filter data** and enter `150000` in **Min** and `200000` in **Max** under **Annual pay lower bound (USD)**. Press Enter after the last value.
3. Check **City counts** again. New York now has 220 filings and Seattle has 188, for a total of 408. The filter checks the lower end of each filing’s wage range. A filing can still qualify if its upper end exceeds $200,000.
4. Click **Clear pay range** to get back to the 614 Google filings. Then click **Clear employer** to compare all employers in those cities again.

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

## Exploration

The map and charts share the same city selection. I can pick cities once, then switch tabs to ask different questions about them. On a smaller screen, scroll below the map to find the tabs.

| Tab | What I use it for |
| --- | --- |
| **Cities** | Compare filing counts and median pay on a scatterplot. |
| **Employers** | Find the largest filers and see how much of each city’s total they account for. |
| **Pay** | Compare the middle 50% of wages and look for extreme values. |
| **Wage levels** | See the share of cases in each level and check how many are missing a level. |

With a tab in focus, use the left and right arrow keys to switch views, or Home and End to jump to the first and last tabs. Your filters stay in place. **Advanced analysis** below the main views opens a separate comparison of wage ranges.

### 1. Start with the 2D map

During my demo, someone asked what the width of the 3D columns meant. I also noticed that tall columns could hide nearby cities. I made 2D the starting view after that feedback.

On the national map, each circle represents a state. Its **area** shows how many filings I could map there. Its **color** shows the median annual wage lower bound across those individual filings. A state with a large circle can still have a relatively low median.

The opening view covers the contiguous U.S. Open **Map settings** above the zoom and 2D/3D controls to change the region, adjust opacity or choose a basemap. The **View** menu also includes Alaska, Hawaii and Puerto Rico. Changing the view moves the map. The national totals still include all eligible filings under the current filters, even those I couldn’t place on the map.

**Auto · streets on zoom** loads [OpenFreeMap](https://openfreemap.org/quick_start/) street detail at zoom 6 and above when you’re online. You can also choose **Always show streets** (`?basemap=streets`) or **Offline · state outlines** (`?basemap=offline`). The local app accepts a custom MapLibre style through `H1B_MAP_STYLE_URL`.

### 2. Zoom in on a group of nearby cities

Click a state circle to zoom in and see a list of its mapped cities. When several cities are close together, the map groups them into a gray circle. The number inside is the **combined filing count**. The list tells you how many cities are in the group.

Click a gray circle to narrow the list to its members. If you still see smaller groups, click again to go one level deeper. **← Back** takes you up one level. **All cities** brings back the full list. When two places share a point, you can still pick either one from the list.

For example, try finding Olympia, Lacey and Tumwater in Washington. With the default filters, they have 13, 9 and 3 filings respectively. Thin rings make small dots easier to spot. When the legend reads **City filings · group scale**, the largest filtered city in that group sets the size scale. Check the key before comparing circles from different groups.

Pay colors keep the same national scale as you zoom. I set the endpoints at the 5th and 95th percentiles of the original city medians. Values beyond either end share the endpoint color, so I use the popup for exact amounts.

### 3. Build your own comparison

You can compare up to **four cities** at once. If I know which city I want, I type its name or state into the search box. Otherwise, I can click a dot in **Cities**, start with a row in **Leading cities by filings**, or open **Discover cities · rankings** and sort by filing count or median annual pay. The rankings have their own minimum case setting. Cities with fewer than 10 filings carry a small-sample warning.

When you add a city manually, the map zooms back out to the U.S. overview. That makes it easier to pick the next city across the country without losing your employer or pay filters. The preset buttons open their own comparison views.

Diamonds and lettered labels mark selected cities on the overview. Hover over a diamond or label, or press Tab to reach a label. The popup gives the filing count, median annual wage lower bound and employer count under your current filters. Press Esc to dismiss it. Click the label to zoom in or choose another state circle to keep exploring.

| Control | What happens |
| --- | --- |
| **×** next to a city | Removes that city. If all four slots are full, this frees one for another city. |
| **Fit cities** | Brings all mapped selections into view. |
| **U.S.** | Returns to the state overview and keeps the selected cities. |
| **Clear cities** | Removes the comparison and keeps the data filters. |
| **Reset** | Clears the cities and filters, returns to **Cities** and closes **Advanced analysis**. |

The search list includes places without coordinates. You can compare them in the charts even when they have no marker on the map.

### 4. Read the scatterplot and change the cutoff

In **Cities**, each dot represents one city. The horizontal axis shows filing count and the vertical axis shows the median annual wage lower bound. I used the same A–D labels on the map and scatterplot so you can follow each city even when the colors look similar. The letters switch between black and white to stay readable against each marker.

By default, **Minimum cases** is 100. With the employer and pay filters cleared, 154 cities meet that cutoff. The vertical dotted line marks 231 filings, and the horizontal one marks about $130,754. Each city counts once when I calculate these medians, so the horizontal line can differ from the national median across individual filings.

Try **Reset**, then search for Olympia, WA, and add it. With just 13 filings, Olympia falls below the cutoff of 100. You can still see its selected dot. Lower the cutoff to 10 and Olympia joins the cities used to calculate the reference lines. Watch the vertical line move from 231 filings to 29 as more small cities enter the calculation. Changing this setting only affects the scatterplot. Click a dot to add or remove a city.

### 5. Explore a region in 3D

Try **Bay Area**, **Greater Seattle** or **New York area**. I picked a few cities for each example. These selections don’t define official metro boundaries.

In **Greater Seattle**, switch between **Move** and **Rotate** and drag the map to see Seattle, Bellevue and Redmond from different angles. Double-click to zoom or turn on wheel zoom. **Map settings** lets you adjust the tilt and column height. Height increases linearly with mapped filings. Every column has the same width within a view.

Bellevue and Redmond look almost equal from some angles. Open **City counts** to see 2,888 filings in Bellevue and 2,727 in Redmond, a difference of 161. The bars start at zero and remain available in 2D, 3D and fullscreen. Use **Fit cities** to frame the selection and **Other cities** to bring surrounding places back into view.

### 6. Compare employers

The two charts in **Employers** answer different questions.

- **Top employers by filings** uses one top-ten list across all selected cities. This lets you compare the same employer across locations. Click a bar to pin the details, then choose **Filter this employer** to update the dashboard.
- **How concentrated are filings?** Here the dashboard ranks employers separately within each city. The segments show the largest filer, ranks 2–5, ranks 6–10 and everyone else. Switch between **Share** and **Cases** to compare percentages or counts.

I counted each legal name separately. For example, Amazon.com Services LLC and Amazon Web Services, Inc. appear as two employers. With a single employer selected, the concentration chart pauses. Click **Clear employer** to bring it back.

### 7. Compare pay and check missing wage levels

In **Pay**, each box covers the middle 50% of reported annual lower bounds. I use all matching filings to calculate the boxplots. **Focused wage range** sets a common axis around the groups’ whiskers. When I want exact values, I click a box to pin its details or choose a city from **Highlight**. Switch to **Full range with extremes** to see the highest and lowest values. The chart draws up to 200 outlier dots per group, keeping the 100 lowest and 100 highest when there are more than 200.

In **Wage levels**, darker purple means a larger share of filings. I used gray for **N/A** because a missing or unrecognized level tells us nothing about how high or low it was. The source doesn’t explain why a level is missing.

Try **NYC vs Seattle**, open **Wage levels** and compare Level II before and after selecting **Known levels only**. The default keeps N/A in the total, while the second option excludes those filings. In Seattle, 2,259 filings were Level II. With all 6,378 filings included, that’s 35.4%. Excluding 1,379 missing levels leaves 4,999 filings, so the share rises to 45.2%. The number of Level II filings stayed the same. Only the denominator changed.

### 8. Check how the wage measure changes the result

Open **Advanced analysis** with **NYC vs Seattle** selected and both data filters cleared. The table lists cities in selection order. I check coverage first because only a fraction of filings include both ends of the pay range.

| City | All · lower | Complete ranges | Paired · lower | Paired · midpoint | Paired · upper |
| --- | ---: | ---: | ---: | ---: | ---: |
| New York | $177,786 | 1,308 (25.7%) | $160,805 | $200,000 | $230,000 |
| Seattle | $167,000 | 911 (14.3%) | $180,710 | $198,855 | $230,400 |

1. Compare **All · lower** with **Paired · lower**. Both columns use the same wage field. The second includes only filings with complete ranges. New York leads in the full sample, but Seattle leads once I keep only complete ranges.
2. Now compare the three **Paired** columns. They use exactly the same filings within each city. I calculate the midpoint for each filing before taking the median. New York comes out slightly higher at the midpoint, while Seattle comes out higher at the upper bound.

Only **35,744 of 111,508 filings (32.1%)** have a valid upper bound nationwide. I leave missing upper bounds blank. The [wage comparison notes](docs/reviewer-response.md#data-and-sensitivity-findings) include the same calculations for Austin and San Francisco.

### 9. Export the comparison

Click **CSV** in **City counts** to download one row per selected city. The file includes filing totals, mapped and unmapped counts, wage statistics, missing wage levels, employer counts and concentration. It also records the employer and pay filters, reporting period, source URLs and snapshot checksum.

The top-ten share is a fraction between 0 and 1. For example, with all employers and pay levels included, Seattle’s value of about `0.8034` displays as 80.3%. The concentration fields stay blank when you filter to one employer. To reproduce [my four-city export](examples/four_city_comparison.csv), click **Reset**, select **Four-city comparison** and download the CSV again.

### Why the map and the comparison can show different counts

I ran into this with **Mountain View, CA**. The Census file has a city and a census-designated place with the same name. Of 2,603 filings, 2,599 listed Santa Clara County, so I could match those to the city (Census ID `0649670`). Four listed other counties. The map shows the 2,599 I could locate. The comparison keeps all 2,603. You can check both counts in the selected-city notes and the CSV.

I used [city aliases](config/city_aliases.csv) and a [county matching rule](config/city_place_overrides.csv) to document those decisions. Run `python scripts/check_geography_revision.py` to compare the datasets and write the [geography audit](data/geography-audits/fy2026-q3.json).

**San Francisco, CA** had a different issue. Its 2025 Census reference point (`0667000`) fell offshore. I used the [GeoNames city point](https://www.geonames.org/5391959/san-francisco.html) at 37.77493, −122.41942 for the 2D and 3D maps. This moves the marker without changing the case records, coverage or the separate city of South San Francisco.

I kept the earlier files so you can check what changed. [The wage data](data/enriched/fy2026-q3/) add upper bounds from the same three quarterly spreadsheets after verifying their checksums. [The map data](data/geocoded/fy2026-q3/) add worksite counties and revised Census matches while keeping all 111,508 case IDs and the same non-geographic values. The app looks in `data/geocoded`, then `data/enriched`, then `data/processed`. Set `H1B_DATA_DIR` to choose another folder. Older datasets can still load without county or upper wage fields.

My [demo notes](docs/reviewer-response.md) cover the feedback, what I changed, related projects, findings and remaining limitations.

## Where the data came from

The FY2026 Q3 spreadsheet only covered April through June. To include decisions from **October 1, 2025 through June 30, 2026**, I combined the [U.S. Department of Labor’s Q1, Q2 and Q3 disclosure files](https://www.dol.gov/agencies/eta/foreign-labor/performance).

I counted each Labor Condition Application (LCA) once using its case number and first worksite. I kept certified, full-time H-1B filings for software developers (SOC 15-1252) with a positive annual wage. That left **111,508 filings** across **3,231 city and state combinations** and **13,727 employer names**.

- **Filings.** One filing doesn’t tell us how many people were hired or how many visas were approved. The data also can’t tell us which jobs are open now.
- **Employer names.** I cleaned up capitalization and spacing. A company can file under several legal names, so the employer count can include multiple entities from the same parent company.
- **Wages.** I used the lower end of the reported annual wage range (`WAGE_RATE_OF_PAY_FROM`). Only 35,744 filings (32.1%) had both endpoints. **Advanced analysis** lets you compare the lower bound, midpoint and upper bound using those same filings. These numbers don’t measure total compensation or account for differences in living costs.
- **Locations.** I could map 106,154 filings (95.2%) to 2,280 places. I kept the other 5,354 in the totals and charts. That’s why the numbers on the map can be lower than the numbers in a comparison.

The [data manifest](data/geocoded/fy2026-q3/manifest.json) lists the source files, dates, row counts and checksums. I also used the [DOL record layout](https://www.dol.gov/sites/dolgov/files/ETA/oflc/pdfs/FY26Q3/LCA_Record_Layout_FY2026_Q3.pdf) and the [Census Gazetteer](https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html).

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
