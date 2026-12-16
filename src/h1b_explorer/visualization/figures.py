"""Figure builders know no file paths, database connections, or callbacks."""

import plotly.graph_objects as go
from plotly.colors import sample_colorscale

from h1b_explorer.domain import WAGE_LEVELS
from h1b_explorer.visualization.palette import (
    FOCUS_PALETTE,
    LEVEL_SCALE,
    SERIES,
    UNKNOWN_SCALE,
    rgb,
)


def cell_text_color(percent, scale=LEVEL_SCALE):
    rgb = sample_colorscale(scale, [percent / 100], colortype="tuple")[0]
    linear = [channel / 12.92 if channel <= .04045 else ((channel + .055) / 1.055) ** 2.4 for channel in rgb]
    luminance = sum(channel * weight for channel, weight in zip(linear, (.2126, .7152, .0722), strict=True))
    return "#ffffff" if luminance < .179 else "#000000"


def base_figure(height: int = 270) -> go.Figure:
    figure = go.Figure()
    figure.update_layout(template="plotly_white", height=height,
                         margin=dict(l=20, r=20, t=20, b=35),
                         font=dict(family="Inter, Arial, sans-serif", size=13, color="#334D45"),
                         paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)",
                         legend=dict(orientation="h", y=1.15, x=0),
                         hoverlabel=dict(bgcolor="#183D33", font_color="white", bordercolor="#183D33"),
                         hovermode="closest", clickmode="event",
                         uirevision="h1b-v1", meta=dict(palette=FOCUS_PALETTE))
    figure.update_xaxes(gridcolor="#E9EFEB", zeroline=False, title_font_size=12)
    figure.update_yaxes(gridcolor="#E9EFEB", zeroline=False, title_font_size=12)
    return figure


def empty_figure(message: str, height: int = 270) -> go.Figure:
    figure = base_figure(height)
    figure.add_annotation(text=message, x=.5, y=.5, xref="paper", yref="paper", showarrow=False)
    figure.update_xaxes(visible=False)
    figure.update_yaxes(visible=False)
    return figure


def employer_ranking(result: dict) -> go.Figure:
    if not result["employer_order"]:
        return empty_figure("No employers match these filters.", 310)
    figure = base_figure(390)
    order = result["employer_order"][::-1]
    lookup = {(r["employer"], r["scope"]): r for r in result["ranking"]}
    for index, scope in enumerate(result["scopes"]):
        rows = [lookup.get((employer, scope), {"cases": 0, "median_wage": None})
                for employer in order]
        figure.add_bar(x=[r["cases"] for r in rows], y=order, orientation="h", name=scope,
                       marker_color=SERIES[index],
                       marker_pattern_shape=("", "/", ".", "x")[index],
                       marker_pattern_fillmode="overlay", marker_pattern_fgcolor="#ffffff",
                       marker_pattern_solidity=.18,
                       customdata=[[employer, r["median_wage"]] for employer, r in zip(order, rows)],
                       hoverinfo="none", meta=dict(kind="employer", scope=scope,
                                                   base_color=SERIES[index]))
    figure.update_layout(barmode="group", showlegend=len(result["scopes"]) > 1,
                         legend=dict(y=1.03, yanchor="bottom", x=0, xanchor="left", font_size=12),
                         margin=dict(l=15, r=15, t=90 if len(result["scopes"]) > 2 else 60, b=35))
    figure.update_xaxes(title="Unique LCA cases", rangemode="tozero", tickformat="~s", nticks=3, tickangle=0)
    figure.update_yaxes(tickvals=order, ticktext=[e if len(e) < 20 else e[:18]+"…" for e in order],
                        automargin=True)
    figure.update_layout(meta=dict(kind="employer", records=result["ranking"], scopes=result["scopes"],
                                   palette=FOCUS_PALETTE))
    return figure


def wage_distribution(result: dict, full_range: bool = False) -> go.Figure:
    if not result["boxes"]:
        return empty_figure("No wage records match these filters.")
    figure = base_figure(320)
    lookup = {r["scope"]: r for r in result["boxes"]}
    for index, scope in enumerate(result["scopes"]):
        row = lookup.get(scope)
        if row is None:
            continue
        label = f"{scope}<br>n = {row['n']:,}"
        color = SERIES[index]
        channels = rgb(color)
        fill = f"rgba({channels[0]},{channels[1]},{channels[2]},0.65)"
        figure.add_trace(go.Box(name=scope, x=[label], q1=[row["q1"]], median=[row["median"]],
                               q3=[row["q3"]], lowerfence=[row["lower_fence"]],
                               upperfence=[row["upper_fence"]], boxpoints=False,
                               marker_color=color, line=dict(color=color, width=2.2),
                               fillcolor=fill, width=.42,
                               customdata=[[row["minimum"], row["maximum"]]],
                               hoverinfo="none", meta=dict(kind="wage", scope=scope,
                                                           base_color=color, base_fill=fill)))
        outliers = [r["wage"] for r in result["outliers"] if r["scope"] == scope]
        if outliers:
            figure.add_scatter(x=[label]*len(outliers), y=outliers, mode="markers",
                               marker=dict(color=color, size=5, opacity=.8,
                                           symbol=("circle", "diamond", "square", "triangle-up")[index]),
                               hoverinfo="none", meta=dict(kind="outlier", scope=scope,
                                                           base_color=color, base_fill="rgba(0,0,0,0)"),
                               showlegend=False)
    figure.update_layout(showlegend=False)
    outlier_count = sum(row["outlier_count"] for row in result["boxes"])
    if not full_range:
        low = min(row["lower_fence"] for row in result["boxes"])
        high = max(row["upper_fence"] for row in result["boxes"])
        figure.update_yaxes(range=[max(0, low * .9), high * 1.15])
    figure.update_layout(meta=dict(kind="wage", records=result["boxes"], scopes=result["scopes"],
                                  full_range=full_range, outlier_count=outlier_count, palette=FOCUS_PALETTE))
    figure.update_layout(margin=dict(l=20, r=20, t=32, b=38))
    figure.update_yaxes(title="Annual wage lower bound (USD)", tickprefix="$", tickformat="~s")
    return figure


def wage_levels(result: dict, known_only: bool = False) -> go.Figure:
    if not result["heat"]:
        return empty_figure("No wage-level records match these filters.", 195)
    levels = WAGE_LEVELS[:-1] if known_only else WAGE_LEVELS
    totals = {scope: sum(row["cases"] for row in result["heat"]
                        if row["scope"] == scope and (not known_only or row["wage_level"] != "N/A"))
              for scope in result["scopes"]}
    adjusted = [{**row, "percent": 100 * row["cases"] / totals[row["scope"]] if totals[row["scope"]] else None}
                for row in result["heat"] if row["wage_level"] in levels]
    lookup = {(r["scope"], r["wage_level"]): r for r in adjusted}
    z, counts = [], []
    for scope in result["scopes"]:
        row = [lookup.get((scope, level), {"percent": 0. if totals[scope] else None, "cases": 0}) for level in levels]
        z.append([v["percent"] for v in row])
        counts.append([v["cases"] for v in row])
    figure = base_figure(245)
    for row_index, scope in enumerate(result["scopes"]):
        for column_index, level in enumerate(levels):
            cell_z = [[None for _ in levels] for _ in result["scopes"]]
            cell_counts = [[None for _ in levels] for _ in result["scopes"]]
            cell_text = [["" for _ in levels] for _ in result["scopes"]]
            cell_z[row_index][column_index] = z[row_index][column_index]
            cell_counts[row_index][column_index] = counts[row_index][column_index]
            value = z[row_index][column_index]
            cell_text[row_index][column_index] = f"{value:.1f}%" if value is not None else "—"
            scale = UNKNOWN_SCALE if level == "N/A" else LEVEL_SCALE
            text_color = cell_text_color(value or 0, scale)
            figure.add_trace(go.Heatmap(x=list(levels), y=result["scopes"], z=cell_z,
                               customdata=cell_counts, text=cell_text, zmin=0, zmax=100,
                               colorscale=scale,
                               texttemplate="%{text}", showscale=False, hoverinfo="none", hoverongaps=False,
                               textfont=dict(color=text_color, size=12),
                               xgap=2, ygap=2,
                               meta=dict(kind="level", scope=scope, level=level, base_scale=scale,
                                         base_text_color=text_color)))
    for scope in result["scopes"]:
        if not totals[scope]:
            figure.add_annotation(x=levels[1], y=scope, text="No known levels" if known_only else "No cases", showarrow=False)
    figure.update_layout(meta=dict(kind="level", records=adjusted, scopes=result["scopes"],
                                   denominator="known levels" if known_only else "all cases",
                                   palette=FOCUS_PALETTE))
    figure.update_layout(margin=dict(l=15, r=15, t=10, b=30))
    figure.update_xaxes(title="LCA prevailing-wage level", side="bottom", showgrid=False,
                        categoryorder="array", categoryarray=list(levels))
    figure.update_yaxes(autorange="reversed", showgrid=False, automargin=True,
                        categoryorder="array", categoryarray=result["scopes"])
    return figure


def wage_sensitivity(result: dict) -> go.Figure:
    rows = [row for row in result.get("sensitivity", []) if row["paired"]]
    if not rows:
        return empty_figure("No valid upper wage endpoints in this view; sensitivity cannot be estimated.", 260)
    order = {scope: i for i, scope in enumerate(result["scopes"])}
    rows.sort(key=lambda row: order[row["scope"]])
    figure = base_figure(290)
    for index, row in enumerate(rows):
        figure.add_shape(type="line", x0=row["lower_median"], x1=row["upper_median"],
                         y0=index, y1=index, layer="below", line=dict(color="#94b4a9", width=3))
    for key, label, symbol, offset in (("lower_median", "Lower", "circle", 0),
                                       ("midpoint_median", "Midpoint", "square", 0),
                                       ("upper_median", "Upper", "diamond", 0)):
        color = {"lower_median": "#25465e", "midpoint_median": "#0d8068", "upper_median": "#ad541c"}[key]
        figure.add_scatter(x=[row[key] for row in rows], y=[i + offset for i in range(len(rows))],
                           mode="markers", name=label, marker=dict(symbol=symbol, size=11, color=color, line=dict(color="white", width=1)),
                           customdata=[[row["scope"], row["paired"], row["total"]] for row in rows],
                           hovertemplate="%{customdata[0]}<br>Median: $%{x:,.0f}<br>Same %{customdata[1]:,} filings of %{customdata[2]:,}<extra>" + label + "</extra>")
    figure.update_xaxes(title="Median annual amount (USD)", tickprefix="$", tickformat="~s",
                        nticks=6, fixedrange=True)
    figure.update_yaxes(tickvals=list(range(len(rows))),
                        ticktext=[f"{row['scope']}<br>paired n={row['paired']:,}" for row in rows],
                        range=[len(rows)-.5, -.5], fixedrange=True, showgrid=False, zeroline=False, automargin=True)
    figure.update_layout(margin=dict(l=15, r=15, t=70, b=40),
                         legend=dict(y=1.08, yanchor="bottom", x=0, xanchor="left", font_size=11,
                                     itemclick=False, itemdoubleclick=False),
                         meta=dict(kind="sensitivity", records=rows))
    return figure
