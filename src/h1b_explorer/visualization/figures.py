"""Figure builders know no file paths, database connections, or callbacks."""

import plotly.graph_objects as go

from h1b_explorer.domain import WAGE_LEVELS

SERIES = ("#127061", "#B8673D")


def base_figure(height: int = 270) -> go.Figure:
    figure = go.Figure()
    figure.update_layout(template="plotly_white", height=height,
                         margin=dict(l=20, r=20, t=20, b=35),
                         font=dict(family="Inter, Arial, sans-serif", size=13, color="#334D45"),
                         paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)",
                         legend=dict(orientation="h", y=1.15, x=0),
                         hoverlabel=dict(bgcolor="#183D33", font_color="white", bordercolor="#183D33"),
                         uirevision="h1b-v1")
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
                       customdata=[[employer, r["median_wage"]] for employer, r in zip(order, rows)],
                       hovertemplate="%{customdata[0]}<br>Cases: %{x:,}<br>Median reported annual pay: $%{customdata[1]:,.0f}<extra>%{fullData.name}</extra>")
    figure.update_layout(barmode="group", showlegend=len(result["scopes"]) > 1,
                         margin=dict(l=15, r=15, t=30, b=35))
    figure.update_xaxes(title="Unique LCA cases", rangemode="tozero", tickformat=",")
    figure.update_yaxes(tickvals=order, ticktext=[e if len(e) < 26 else e[:24]+"…" for e in order],
                        automargin=True)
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
        figure.add_trace(go.Box(name=label, x=[label], q1=[row["q1"]], median=[row["median"]],
                               q3=[row["q3"]], lowerfence=[row["lower_fence"]],
                               upperfence=[row["upper_fence"]], boxpoints=False,
                               marker_color=SERIES[index % 2], width=.42,
                               customdata=[[row["minimum"], row["maximum"]]],
                               hovertemplate="Q1: $%{q1:,.0f}<br>Median: $%{median:,.0f}<br>Q3: $%{q3:,.0f}<extra>%{fullData.name}</extra>"))
        outliers = [r["wage"] for r in result["outliers"] if r["scope"] == scope]
        if outliers:
            figure.add_scatter(x=[label]*len(outliers), y=outliers, mode="markers",
                               marker=dict(color=SERIES[index % 2], size=5, opacity=.5,
                                           symbol="circle" if index == 0 else "diamond"),
                               hovertemplate="Reported annual pay: $%{y:,.0f}<extra></extra>",
                               showlegend=False)
    figure.update_layout(showlegend=False)
    outlier_count = sum(row["outlier_count"] for row in result["boxes"])
    if not full_range:
        low = min(row["lower_fence"] for row in result["boxes"])
        high = max(row["upper_fence"] for row in result["boxes"])
        figure.update_yaxes(range=[max(0, low * .9), high * 1.15])
    figure.add_annotation(text=f"{'Full' if full_range else 'Focused'} range · {outlier_count:,} outlier cases in the full sample",
                          x=0, y=1.05, xref="paper", yref="paper", showarrow=False,
                          xanchor="left", font=dict(size=11, color="#52667C"))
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
    figure.add_trace(go.Heatmap(x=list(WAGE_LEVELS), y=result["scopes"], z=z,
                               customdata=counts, zmin=0, zmax=100,
                               colorscale=[[0, "#F0F6F2"], [.35, "#A7D3C0"], [1, "#165C4A"]],
                               texttemplate="%{z:.0f}%", showscale=False,
                               hovertemplate="%{y}<br>Level %{x}<br>%{customdata:,} cases<br>%{z:.1f}% of this city's cases<extra></extra>"))
    figure.update_layout(margin=dict(l=15, r=15, t=10, b=30))
    figure.update_xaxes(title="LCA prevailing-wage level", side="bottom", showgrid=False)
    figure.update_yaxes(autorange="reversed", showgrid=False, automargin=True)
    return figure
