# Revision in response to demo feedback

Original review on December 9, 2026. Updated on December 12, 2026. The included period remains October 1, 2025-June 30, 2026; this is not a claim that the snapshot covers current vacancies or the latest complete fiscal year.

## Changes by feedback item

| Feedback | Implemented response | Interpretation and limit |
| --- | --- | --- |
| 3D thickness has no stated meaning | The primary map now uses 2D circles with area proportional to cases. Optional 3D has common thickness and linear case heights; the interface explicitly states that thickness carries no data. | No unique analytical benefit of 3D is claimed. Exact counts remain directly labeled. |
| Irrelevant geography and low-contrast marks | Neutral local U.S. state geometry is the default; no background city/country labels are loaded. Only dataset places have colored marks. Active circles have a dark edge and selected cities have redundant outlined rings. | The outside background is neutral. Optional online streets suppress unrelated place/country labels. Representative points are not precise worksites. |
| Nearby cities overlap | Manual selections return to the state overview with lettered labels and diamonds for visible selected cities. Fit cities frames the mapped selections. Thin rings and collision-aware A–D callouts replace thick overlapping halos. A permanent searchable list supports single-click city selection and pinned selected chips without obstructing the map. Map groups focus that list; typing searches all cities, and choosing a row resets the scope. Auto street detail adds roads, water and buildings at city zoom. | Callouts move to avoid collisions. San Francisco uses a documented onshore display point, with the original Census coordinates preserved in the snapshot. National state circles show mapped filing counts and case-level median pay. Regional group labels show combined filing counts, with city counts in the tooltip. Identical representative points cannot be separated by zoom, but every member remains directly selectable in the list. Unlocated and zero-result selected cities also remain available. |
| Wage-level blue looks like City A | Shares use a separate sequential white-to-purple scale; city identity uses blue, orange, green and pink with labels and patterns. | A diverging scale is not appropriate for nonnegative shares without a meaningful center. |
| Only two cities / NYC-Seattle demo | Up to four cities are supported. A four-city preset includes NYC, Seattle, Austin and San Francisco. All comparison charts and CSV include all selections. National rankings and the national overview remain available. | Four is a readability limit. Selected examples do not generalize to the nation; the interface says so. |
| Legal names distort company concentration | The ranking is labeled legal entity and a prominent note explains separate Amazon entities. The independent within-city concentration view and CSV report legal-name concentration. The employer comparison chart retains its shared top-ten list. | Parent groups are not merged without a reviewed ownership mapping. The chosen response is the reviewer's explicit alternative of prominently stating the limitation. |
| Lower wage bounds need sensitivity | A separate immutable snapshot retains valid source upper endpoints. The new sensitivity view compares lower, per-case midpoint and upper medians on the same paired subset, with per-city coverage. | Missing endpoints are not filled, and midpoint is not estimated actual pay. Lower-bound filters remain fixed across scenarios. |
| N/A deserves an explanation | N/A is neutral gray, with per-city counts/shares and an explicit note that it is not Level 0. A known-level-only option recomputes denominators and labels the exclusion. | The available field cannot establish why a particular filing lacks a recognized level. No causal explanation is invented. |
| Localhost, one snapshot, related work | README covers locked dependencies, data roots, offline mode, source hashes, rebuild commands and tests. Prior labor-market systems are compared below. | No public deployment or longitudinal validation is claimed. |
| Buzzer artifacts in audio | No H-1B demo recording was supplied in this task; audio has not been modified. | A new recording should use the sequence below and be listened to end-to-end. Repairing an existing recording requires its file. |

## What the revised views reveal

In the unfiltered city comparison, New York has 1,183 employer legal names across 5,087 filings. Seattle has 297 across 6,378. Each city's ten largest names account for 1,779 New York filings (35.0%) and 5,124 Seattle filings (80.3%). The ten largest names ranked across both cities together cover 6,570 of 11,465 filings (57.3%). The two approaches use different lists. These historical filing counts do not establish hiring availability.

The scatterplot opens with 154 cities meeting the 100-case minimum. The chart exposes additional cities through the minimum control. The Bay Area, Greater Seattle and New York area presets demonstrate regional 3D exploration. Precise counts, geographic coverage, and a collapsible panel remain available in fullscreen.

## Data and sensitivity findings

December 12 geography correction: Mountain View, CA had been excluded from the map because its normalized Census name is shared by a city and a CDP. A county-qualified rule now maps 2,599 filings explicitly reporting Santa Clara County to Census GEOID 0649670. Four filings reporting other counties remain unlocated, with a visible coverage explanation; every comparison retains all 2,603 cases. The new `data/geocoded/fy2026-q3` snapshot preserves all non-geographic values and all previously located points. Its audit is in `data/geography-audits/fy2026-q3.json`. National mapped coverage is now 106,154/111,508 (95.2%); the original geography snapshots remain available.

The enriched snapshot was prepared from the three original quarterly Excel files after verifying each against its recorded SHA-256. A bidirectional comparison of all original columns between the original and enriched Parquet snapshots returned **zero changed records**. Cohort size stays **111,508**. There are **35,744 valid upper endpoints (32.1%)**, **75,764 unavailable upper endpoints**, and zero invalid finite/nonmissing upper endpoints in this cohort. Unavailable includes blank and zero source upper bounds; none are treated as equality with the lower bound.

With no employer/pay filter, the four-city example gives:

| City | All cases | All-case lower median | Valid range cases | Paired coverage | Paired lower median | Paired midpoint median | Paired upper median |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| New York, NY | 5,087 | $177,786 | 1,308 | 25.7% | $160,805 | $200,000 | $230,000 |
| Seattle, WA | 6,378 | $167,000 | 911 | 14.3% | $180,710 | $198,855 | $230,400 |
| Austin, TX | 3,379 | $140,400 | 1,207 | 35.7% | $139,152 | $166,500 | $197,000 |
| San Francisco, CA | 3,271 | $200,000 | 1,272 | 38.9% | $190,000 | $225,000 | $250,000 |

These figures show why a single wage ranking is fragile. NYC exceeds Seattle in the all-case lower medians, but the direction differs in the paired-subset lower medians. Within the same paired subset, the midpoint medians are NYC $200,000 versus Seattle $198,855, while the upper medians are NYC $230,000 versus Seattle $230,400. Changes in endpoint choice and in sample membership are distinct effects. None identifies actual compensation, an adjusted city premium or a causal effect of location.

N/A wage levels are **431/5,087 (8.5%)** in NYC and **1,379/6,378 (21.6%)** in Seattle for the unfiltered example. Seattle has more missing level information; treating N/A as a low wage level would misstate the composition. Known-level percentages divide by 4,656 and 4,999 respectively, while all-case percentages retain N/A. The original level field does not explain the missingness mechanism.

## Related labor-market visualization systems

Sources were read on December 9, 2026. The comparison below describes the providers' own documentation, not an independent benchmark or a claim of global novelty.

| System | What the primary documentation supports | What this project adopts or changes |
| --- | --- | --- |
| [BLS OEWS Maps](https://www.bls.gov/help/def/oesmaps.htm) | Occupational and geographic selection, employment/wage measures, wage percentiles, and a map with a data table. | Adopt explicit occupation/geography scope and complementary exact lookup. Our LCA cases and disclosed lower bounds are not OEWS employment counts or observed worker-wage estimates, so they are not substituted for BLS benchmarks. |
| [Census OnTheMap](https://lehd.ces.census.gov/applications/) | Workplace/residential distributions, workforce filters, geographic analysis and downloadable companion reports based on LODES. | Adopt coordinated geographic overview and comparison/reporting. LCA first-worksite data cannot establish commuting flows or home locations, so this app does not reproduce those analyses. |
| [H1B Data Hub methodology](https://h1bdatahub.com/methodology) | LCA rather than person/visa counts; annualized lower-bound salaries; certified salary records; a wage cap; selected employer-name harmonization while distinct legal entities remain separate. | Use an explicit H-1B/software/full-time/yearly cohort, retain extremes with inspection controls rather than a new hard cap, prominently disclose legal-entity scope, and add paired-endpoint sensitivity and visible mapping/missingness coverage. The two systems' totals are not directly comparable because cohort policies differ. |

The project's contribution is a scoped, reproducible comparison workflow that makes these measurement choices visible. It is a refinement of established mapping, ranking, distribution and coordinated-view patterns, not a new labor-market estimator. Course references and encoding decisions are documented in [architecture.md](architecture.md).

## Reproduce

From the repository root, install `requirements.txt`, then run `h1b-explorer serve`. The included geocoded snapshot is selected automatically; the server performs no source downloads at startup. `H1B_DATA_DIR=data/enriched h1b-explorer serve` opens the wage-enriched snapshot with original geography. `H1B_DATA_DIR=data/processed h1b-explorer serve` opens the original snapshot, where range sensitivity is explicitly unavailable.

To rebuild independently:

```sh
h1b-explorer download --dataset fy2026-q3
h1b-explorer prepare --dataset fy2026-q3 --output data/rebuilt/fy2026-q3
H1B_DATA_DIR=data/rebuilt h1b-explorer serve
```

Each source receipt contains dates, row counts and hashes. `data/enriched/fy2026-q3/manifest.json` records the enriched Parquet checksum. Upper-bound parsing is optional and backwards-compatible; an older snapshot never receives made-up upper bounds. Tests exercise invalid/missing endpoints, matched subsets, known-level denominators, four-city ordering, zero-result cities and area scaling.

## Suggested demo sequence

1. Open the default national 2D view. State the cohort and the reporting dates, then explain area versus salary color and the mapping coverage.
2. Click a state circle, then compare two cities using the scatterplot or list. Choose the Greater Seattle preset to see three nearby cities in 3D. Use Fit cities and fullscreen. Explain the equal column widths and verify the counts in the collapsible panel.
3. Choose NYC vs Seattle. Contrast the common ranking with the independently ranked legal entities in each city. Then try Four-city comparison.
4. Inspect wage levels and N/A counts. Switch to known-only percentages, state the denominator change, then restore all-case percentages.
5. Show endpoint sensitivity with its paired sample sizes. Explain why a different endpoint/subset can change a ranking, then download the CSV.
6. Close with the single-period, first-worksite, employer-mix and unobserved-actual-pay limits. Use a clean audio track and listen to the exported video before submission.
