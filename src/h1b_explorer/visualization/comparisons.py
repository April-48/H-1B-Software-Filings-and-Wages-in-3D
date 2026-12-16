"""Linked city comparisons. All values here come from filtered aggregates."""
from statistics import median

from h1b_explorer.visualization.figures import base_figure, empty_figure
from h1b_explorer.visualization.palette import SERIES, contrast_text, rgb

BANDS = (
    ("largest", "Largest", "#13493f"),
    ("next_four", "2–5", "#267d71"),
    ("next_five", "6–10", "#72b6a7"),
    ("remaining", "Others", "#d6e7e2"),
)


def ordered(result, name):
    lookup = {row["scope"]: row for row in result[name]}
    return [lookup[scope] for scope in result["scopes"] if scope in lookup]


def concentration_figure(result, basis="share"):
    rows = ordered(result, "concentration")
    if not rows:
        return empty_figure("No filings to compare.", 235)
    if result.get("filters", {}).get("employer"):
        return empty_figure("Clear the employer filter to compare concentration.", 215)
    share = basis == "share"
    fig = base_figure(250)
    for key, label, color in BANDS:
        values = [r[key] / r["total"] if share else r[key] for r in rows]
        fig.add_bar(
            name=label, x=values, y=[r["scope"] for r in rows], orientation="h",
            marker_color=color, width=.56,
            customdata=[[r[key], r[key] / r["total"]] for r in rows],
            texttemplate="%{x:.1%}" if share else "%{x:,.0f}",
            textposition="inside", insidetextanchor="middle", constraintext="inside",
            insidetextfont=dict(color="#183b31" if key in ("remaining", "next_five") else "white"),
            hovertemplate=("%{y} · " + label + "<br>%{customdata[0]:,} cases"
                           " · %{customdata[1]:.1%}<extra></extra>"))
    fig.update_layout(barmode="stack", margin=dict(l=10, r=18, t=48, b=38),
                      uniformtext=dict(mode="hide", minsize=10), uirevision=None,
                      legend=dict(x=0, y=1.04, yanchor="bottom", traceorder="normal",
                                  itemclick=False, itemdoubleclick=False, font_size=11))
    fig.update_xaxes(range=[0, 1] if share else [0, max(r["total"] for r in rows)],
                     tickformat=".0%" if share else "~s", nticks=5,
                     title="Share of filings" if share else "LCA cases", fixedrange=True)
    fig.update_yaxes(autorange="reversed", automargin=True, showgrid=False, fixedrange=True)
    return fig


def scatter_figure(catalog, selected, minimum=100):
    """Reference lines are medians across eligible cities, one vote per city."""
    eligible = [row for row in catalog if row["cases"] >= minimum]
    ids = {row["city_id"]: row for row in catalog}
    pins = [ids[key] for key in selected if key in ids]
    if not eligible and not pins:
        return empty_figure("Lower the minimum or broaden your filters.", 330)
    fig = base_figure(330)

    def points(rows, chosen):
        if not rows:
            return
        slots = [selected.index(r["city_id"]) for r in rows] if chosen else []
        fills = [SERIES[i] for i in slots]
        labels = [contrast_text(c / 255 for c in rgb(fill)) for fill in fills]
        fig.add_scatter(
            x=[r["cases"] for r in rows], y=[r["median_wage"] for r in rows],
            customdata=[[r["city_id"], r["city_label"], r["employers"],
                         " · below minimum" if r["cases"] < minimum else ""] for r in rows],
            text=[chr(65 + i) for i in slots] if chosen else None,
            textfont=dict(color=labels, size=12, weight=700, family="Arial, sans-serif") if chosen else None,
            mode="markers+text" if chosen else "markers",
            marker=dict(size=20 if chosen else 8, opacity=1 if chosen else .8,
                        color=fills if chosen else "#357b70",
                        line=dict(color="white", width=1.3 if chosen else .6)),
            hovertemplate=("<b>%{customdata[1]}</b>%{customdata[3]}<br>"
                           "%{x:,} cases · %{customdata[2]:,} legal entities<br>"
                           "$%{y:,.0f} median lower bound<extra></extra>"), showlegend=False)
    points([r for r in eligible if r["city_id"] not in selected], False)
    points(pins, True)
    if eligible:
        line = dict(color="#718c83", width=1.1, dash="dot")
        fig.add_vline(x=median(r["cases"] for r in eligible), line=line, layer="below")
        fig.add_hline(y=median(r["median_wage"] for r in eligible), line=line, layer="below")
    fig.update_layout(margin=dict(t=14, b=44, l=12, r=20), uirevision=None,
                      hoverdistance=12, dragmode=False)
    fig.update_xaxes(title="LCA cases per city", tickformat="~s", nticks=6,
                     rangemode="tozero", fixedrange=True, automargin=True)
    fig.update_yaxes(title="Median lower bound (USD)", tickprefix="$", tickformat="~s",
                     fixedrange=True, automargin=True)
    return fig


def comparison_headline(result):
    rows = ordered(result, "boxes")
    if not rows:
        return "No matching filings. Broaden the filters or change your city selection."
    if result["scopes"] == ["United States"]:
        top = result["city_catalog"][:2]
        if not top:
            return "No labeled cities in this view."
        leader = top[0]
        if len(top) > 1 and leader["cases"] == top[1]["cases"]:
            return f"Several cities share the highest filing count ({leader['cases']:,})."
        return (f"{leader['city_label']} leads with {leader['cases']:,} filings "
                f"and a median annual lower bound of ${leader['median_wage']:,.0f}.")
    if len(rows) != len(result["scopes"]):
        return f"{len(rows)} of {len(result['scopes'])} selected cities have filings under these filters."
    small = " Small sample (n < 10)." if any(r["n"] < 10 for r in rows) else ""
    if len(rows) == 1:
        row = rows[0]
        return (f"{row['scope']} has {row['n']:,} filings with a median annual lower bound "
                f"of ${row['median']:,.0f}.{small}")
    by_pay = sorted(rows, key=lambda r: r["median"])
    low, high = by_pay[0], by_pay[-1]
    if len(rows) == 2:
        few, many = sorted(rows, key=lambda r: r["n"])
        volume = (f"{many['scope']} has {many['n']/few['n'] - 1:.1%} more filings than {few['scope']}"
                  if many["n"] != few["n"] else "Both cities have the same filing count")
        pay = (f"{high['scope']} has a ${high['median'] - low['median']:,.0f} higher median wage lower bound"
               if high["median"] != low["median"] else "Their median wage lower bounds are equal")
        return f"{volume}. {pay}.{small}"
    return (f"Across {len(rows)} cities, median wage lower bounds range from "
            f"${low['median']:,.0f} to ${high['median']:,.0f}.{small}")


def sensitivity_headline(result):
    paired = [r for r in ordered(result, "sensitivity") if r["paired"]]
    if not paired:
        return "No complete wage ranges in this selection"
    if len(paired) == len(result["scopes"]) == 2:
        a, b = paired
        keys = ("lower_median", "midpoint_median", "upper_median")
        gaps = [a[key] - b[key] for key in keys]
        if min(gaps) < 0 < max(gaps):
            return "The two cities switch places when the wage measure changes"
    return "How does the wage measure affect reported pay?"
