"""Camera-independent city counts for a shared, zero-based 2D comparison."""

from h1b_explorer.visualization.palette import SERIES


def city_count_comparison(result: dict, selected: tuple[str, ...], small_sample_n: int) -> dict:
    boxes = {row["scope"]: row for row in result["boxes"]}
    located = {row["city_id"] for row in result["cities"]}
    coverage = {row["city_id"]: row.get("located_cases", 0) for row in result.get("city_catalog", [])}
    mapped_counts = {row["city_id"]: row["cases"] for row in result["cities"]}
    concentration = {row["scope"]: row for row in result.get("concentration", [])}
    rows = []
    for index, city_id in enumerate(selected):
        label = result["scopes"][index]
        stats = boxes.get(label, {})
        count = stats.get("n", 0)
        mapped_cases = coverage.get(city_id, mapped_counts.get(city_id, 0))
        sensitivity = next((row for row in result.get("sensitivity", []) if row["scope"] == label), {})
        unknown = sum(row["cases"] for row in result["heat"] if row["scope"] == label and row["wage_level"] == "N/A")
        mix = concentration.get(label, {})
        top_ten = count - mix["remaining"] if mix and not result.get("filters", {}).get("employer") else None
        rows.append(dict(employer_count=mix.get("employers", 0),
                         largest_employer=mix.get("largest") if top_ten is not None else None,
                         top_ten=top_ten, top_ten_share=top_ten / count if top_ten is not None and count else None,
                         city_id=city_id, label=label, cases=count,
                         median_wage=stats.get("median"), color=SERIES[index],
                         na_cases=unknown, paired_cases=sensitivity.get("paired", 0),
                         paired_lower=sensitivity.get("lower_median"), paired_midpoint=sensitivity.get("midpoint_median"),
                         paired_upper=sensitivity.get("upper_median"),
                         mapped=city_id in located, mapped_cases=mapped_cases,
                         unmapped_cases=max(0, count - mapped_cases), small_sample=0 < count < small_sample_n))
    summary = "Select a second city to compare exact filing counts."
    if len(rows) > 2:
        summary = f"{len(rows)} cities · {sum(row['cases'] for row in rows):,} cases under current filters. Read the shared baseline for exact comparisons."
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
