"""Bounded map payload: city aggregates only, with a stable dataset color domain."""

from plotly.colors import sample_colorscale


def map_payload(result: dict, selected: tuple[str, ...], small_sample_n: int) -> dict:
    low, high = result["color_range"]["low"], result["color_range"]["high"]
    cities = result["cities"]
    ratios = [(city["median_wage"] - low) / (high - low) if high > low else .5 for city in cities]
    colors = sample_colorscale("Viridis", [max(0., min(1., ratio)) for ratio in ratios],
                               colortype="tuple") if cities else []
    rows = []
    for city, rgb in zip(cities, colors, strict=True):
        rows.append({**city, "color": [round(channel * 255) for channel in rgb],
                     "selected": city["city_id"] in selected,
                     "selection_index": selected.index(city["city_id"]) if city["city_id"] in selected else -1,
                     "small_sample": city["cases"] < small_sample_n})
    return {"cities": rows, "color_low": low, "color_high": high,
            "dataset_id": result["manifest"]["dataset_id"],
            "max_cases": result["baseline_max_cases"] or 1}
