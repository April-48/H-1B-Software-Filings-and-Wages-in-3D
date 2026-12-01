"""Camera-independent city counts for a shared, zero-based 2D comparison."""

from h1b_explorer.visualization.palette import SERIES


def city_count_comparison(result: dict, selected: tuple[str, ...], small_sample_n: int) -> dict:
    boxes = {row["scope"]: row for row in result["boxes"]}
    located = {row["city_id"] for row in result["cities"]}
    rows = []
    for index, city_id in enumerate(selected):
        label = result["scopes"][index]
        stats = boxes.get(label, {})
        count = stats.get("n", 0)
        rows.append(dict(city_id=city_id, label=label, cases=count,
                         median_wage=stats.get("median"), color=SERIES[index],
                         mapped=city_id in located, small_sample=0 < count < small_sample_n))
    summary = "Select a second city to compare exact filing counts."
    if len(rows) == 2:
        low, high = sorted(rows, key=lambda row: row["cases"])
        difference = high["cases"] - low["cases"]
        if not high["cases"]:
            summary = "No cases in either selected city under the current filters."
        elif not difference:
            summary = f"Both selected cities have {high['cases']:,} cases."
        elif not low["cases"]:
            unit = "case" if difference == 1 else "cases"
            summary = f"{high['label']} has {difference:,} more {unit}; {low['label']} has zero."
        else:
            unit = "case" if difference == 1 else "cases"
            summary = (f"{high['label']} has {difference:,} more {unit} "
                       f"(+{difference / low['cases']:.1%} vs {low['label']}).")
    return dict(rows=rows, axis_max=max((row["cases"] for row in rows), default=0), summary=summary)
