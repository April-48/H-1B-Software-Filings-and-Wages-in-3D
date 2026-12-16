"""Small presentation helpers for filtered city discovery and scope labels."""

from dash import html


def city_label(city_id):
    state, city = city_id.split("|", 1)
    return f"{city.title()}, {state}"


def city_choices(catalog, selected=()):
    rows = {row["city_id"]: row for row in catalog or []}
    # Keep a selected city available when filters reduce its population to zero.
    for city in selected:
        if city and city not in rows:
            rows[city] = {"city_id": city, "city_label": city_label(city), "cases": 0}
    return [{"label": f"{row['city_label']} ({row['cases']:,})", "value": row["city_id"]}
            for row in rows.values()]


def ranked_cities(catalog, order="cases", minimum=10, limit=10):
    rows = [row for row in catalog or [] if row["cases"] >= int(minimum or 1)]
    key = "median_wage" if order == "pay" else "cases"
    return sorted(rows, key=lambda row: (-row[key], -row["cases"], row["city_id"]))[:limit]


def ranking_table(rows, selected=()):
    def action(city):
        chosen = city in selected
        label = f"Remove {chr(65 + selected.index(city))}" if chosen else "+ Add"
        return html.Button(label, type="button", className="city-rank-action",
                           disabled=not chosen and len(selected) >= 4,
                           **{"data-city-id": city, "aria-pressed": str(chosen).lower(),
                              "aria-label": f"{label} · {city_label(city)}"})

    if not rows:
        return html.P("No cities meet this sample threshold. Lower the minimum or broaden the data filters.",
                      className="ranking-empty", role="status")
    return html.Table([
        html.Caption("Top cities under current employer and pay filters. Unlocated cities are included."),
        html.Thead(html.Tr([html.Th("City", scope="col"), html.Th("Cases", scope="col"),
                           html.Th("Median pay", scope="col"), html.Th("Compare", scope="col")])),
        html.Tbody([html.Tr([
            html.Td([html.Strong(row["city_label"]),
                     html.Small("Unlocated" if not row["located_cases"] else "Small sample · n < 10")
                     if not row["located_cases"] or row["cases"] < 10 else None]),
            html.Td(f"{row['cases']:,}"), html.Td(f"${row['median_wage']:,.0f}"),
            html.Td(action(row["city_id"])),
        ]) for row in rows]),
    ], className="city-ranking-table")
