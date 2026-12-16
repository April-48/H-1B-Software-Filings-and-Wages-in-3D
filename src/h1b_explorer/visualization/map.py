"""Bounded map payload: city aggregates only, with a stable dataset color domain."""

from plotly.colors import sample_colorscale

from h1b_explorer.visualization.city_comparison import city_count_comparison
from h1b_explorer.visualization.palette import CONTEXT, SERIES, VALUE_SCALE, rgb

# Census place 0667000 has an offshore internal point. Use the populated place
# for display only, before clustering, camera fitting and both rendering modes.
# https://www.geonames.org/5391959/san-francisco.html
DISPLAY_POINTS = {"CA|SAN FRANCISCO": {"latitude": 37.77493, "longitude": -122.41942}}


def map_payload(result: dict, selected: tuple[str, ...], small_sample_n: int) -> dict:
    low, high = result["color_range"]["low"], result["color_range"]["high"]
    states = result.get("states", [])
    cities = result["cities"] + states
    totals = {city["city_id"]: city["cases"] for city in result.get("city_catalog", [])}
    ratios = [(city["median_wage"] - low) / (high - low) if high > low else .5 for city in cities]
    colors = sample_colorscale(VALUE_SCALE, [max(0., min(1., ratio)) for ratio in ratios],
                               colortype="tuple") if cities else []
    rows, state_rows = [], []
    for city, channels in zip(cities, colors, strict=True):
        if "city_id" not in city:
            state_rows.append({**city, "color": [round(c * 255) for c in channels],
                               "small_sample": city["cases"] < small_sample_n})
            continue
        rows.append({**city, **DISPLAY_POINTS.get(city["city_id"], {}),
                     "color": [round(channel * 255) for channel in channels],
                     "comparison_cases": totals.get(city["city_id"], city["cases"]),
                     "unmapped_cases": max(0, totals.get(city["city_id"], city["cases"]) - city["cases"]),
                     "selected": city["city_id"] in selected,
                     "selection_index": selected.index(city["city_id"]) if city["city_id"] in selected else -1,
                     "comparison_color": rgb(SERIES[selected.index(city["city_id"])]) if city["city_id"] in selected else None,
                     "small_sample": city["cases"] < small_sample_n})
    comparison = city_count_comparison(result, selected, small_sample_n)
    manifest = result["manifest"]
    comparison["metadata"] = {
        "dataset_id": manifest["dataset_id"],
        "period_start": manifest.get("period_start", ""),
        "period_end": manifest.get("period_end", ""),
        "cohort": manifest.get("cohort", ""),
        "wage_definition": manifest.get("wage_definition", ""),
        "source_url": "; ".join(row["url"] for row in manifest.get("sources", []) if row.get("url")) or manifest.get("source_url", ""),
        "snapshot_sha256": manifest.get("parquet_sha256", ""),
        **result.get("filters", {}),
    }
    return {"states": state_rows, "max_state_cases": result.get("baseline_max_state_cases") or 1,
            "cities": rows, "color_low": low, "color_high": high,
            "dataset_id": result["manifest"]["dataset_id"],
            "max_cases": result["baseline_max_cases"] or 1, "context_color": [*rgb(CONTEXT), 100],
            "comparison": comparison}
