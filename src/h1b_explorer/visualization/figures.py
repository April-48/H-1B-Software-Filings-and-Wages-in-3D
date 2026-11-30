"""Figure builders know no file paths, database connections, or callbacks."""

import plotly.graph_objects as go
from plotly.colors import sample_colorscale

from h1b_explorer.domain import WAGE_LEVELS
from h1b_explorer.visualization.palette import FOCUS_PALETTE, SERIES, VALUE_SCALE, rgb

LEVEL_SCALE = VALUE_SCALE


def cell_text_color(percent):
    rgb = sample_colorscale(LEVEL_SCALE, [percent / 100], colortype="tuple")[0]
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
    figure = base_figure(310)
    order = result["employer_order"][::-1]
    lookup = {(r["employer"], r["scope"]): r for r in result["ranking"]}
    for index, scope in enumerate(result["scopes"]):
        rows = [lookup.get((employer, scope), {"cases": 0, "median_wage": None})
                for employer in order]
        figure.add_bar(x=[r["cases"] for r in rows], y=order, orientation="h", name=scope,
                       marker_color=SERIES[index % 2],
                       marker_pattern_shape="" if index == 0 else "/",
                       marker_pattern_fillmode="overlay", marker_pattern_fgcolor="#ffffff",
                       marker_pattern_solidity=.18,
                       customdata=[[employer, r["median_wage"]] for employer, r in zip(order, rows)],
                       hoverinfo="none", meta=dict(kind="employer", scope=scope,
                                                   base_color=SERIES[index % 2]))
    figure.update_layout(barmode="group", showlegend=len(result["scopes"]) > 1,
                         legend=dict(y=1.03, yanchor="bottom", x=0, xanchor="left", font_size=12),
                         margin=dict(l=15, r=15, t=60 if len(result["scopes"]) > 1 else 30, b=35))
    figure.update_xaxes(title="Unique LCA cases", rangemode="tozero", tickformat="~s", nticks=3, tickangle=0)
    figure.update_yaxes(tickvals=order, ticktext=[e if len(e) < 20 else e[:18]+"…" for e in order],
                        automargin=True)
    figure.update_layout(meta=dict(kind="employer", records=result["ranking"], scopes=result["scopes"],
                                   palette=FOCUS_PALETTE))
    return figure


def wage_distribution(result: dict, full_range: bool = False) -> go.Figure:
    if not result["boxes"]:
        return empty_figure("No wage records match these filters.")
    figure = base_figure(280)
    lookup = {r["scope"]: r for r in result["boxes"]}
    for index, scope in enumerate(result["scopes"]):
        row = lookup.get(scope)
        if row is None:
            continue
        label = f"{scope}<br>n = {row['n']:,}"
        color = SERIES[index % 2]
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
                                           symbol="circle" if index == 0 else "diamond"),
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


def wage_levels(result: dict) -> go.Figure:
    if not result["heat"]:
        return empty_figure("No wage-level records match these filters.", 195)
    lookup = {(r["scope"], r["wage_level"]): r for r in result["heat"]}
    z, counts = [], []
    for scope in result["scopes"]:
        row = [lookup.get((scope, level), {"percent": 0., "cases": 0}) for level in WAGE_LEVELS]
        z.append([v["percent"] for v in row])
        counts.append([v["cases"] for v in row])
    figure = base_figure(195)
    for row_index, scope in enumerate(result["scopes"]):
        for column_index, level in enumerate(WAGE_LEVELS):
            cell_z = [[None for _ in WAGE_LEVELS] for _ in result["scopes"]]
            cell_counts = [[None for _ in WAGE_LEVELS] for _ in result["scopes"]]
            cell_text = [["" for _ in WAGE_LEVELS] for _ in result["scopes"]]
            cell_z[row_index][column_index] = z[row_index][column_index]
            cell_counts[row_index][column_index] = counts[row_index][column_index]
            cell_text[row_index][column_index] = f"{z[row_index][column_index]:.0f}%"
            text_color = cell_text_color(z[row_index][column_index])
            figure.add_trace(go.Heatmap(x=list(WAGE_LEVELS), y=result["scopes"], z=cell_z,
                               customdata=cell_counts, text=cell_text, zmin=0, zmax=100,
                               colorscale=LEVEL_SCALE,
                               texttemplate="%{text}", showscale=False, hoverinfo="none", hoverongaps=False,
                               textfont=dict(color=text_color),
                               xgap=2, ygap=2,
                               meta=dict(kind="level", scope=scope, level=level, base_scale=LEVEL_SCALE,
                                         base_text_color=text_color)))
    figure.update_layout(meta=dict(kind="level", records=result["heat"], scopes=result["scopes"],
                                   palette=FOCUS_PALETTE))
    figure.update_layout(margin=dict(l=15, r=15, t=10, b=30))
    figure.update_xaxes(title="LCA prevailing-wage level", side="bottom", showgrid=False,
                        categoryorder="array", categoryarray=list(WAGE_LEVELS))
    figure.update_yaxes(autorange="reversed", showgrid=False, automargin=True,
                        categoryorder="array", categoryarray=result["scopes"])
    return figure
