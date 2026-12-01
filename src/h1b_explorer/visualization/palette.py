"""Shared semantic colors for figures, map payloads and CSS legends."""

from plotly.colors import get_colorscale

SERIES = ("#0072B2", "#D55E00")
# Retain Viridis's ordered blue-to-teal-to-gold segment. Rebase its stops
# without changing salary cutoffs, percentage domains or any data values.
_VIRIDIS = get_colorscale("Viridis")[2:]
_START = _VIRIDIS[0][0]
VALUE_SCALE = [[(stop - _START) / (1 - _START), color] for stop, color in _VIRIDIS]
CONTEXT = "#C5CFDB"
OUTLINE = "#0F172A"
FOCUS_PALETTE = {"context": CONTEXT, "outline": OUTLINE}


def rgb(color):
    return [int(color[start:start + 2], 16) for start in (1, 3, 5)]


def gradient():
    return "linear-gradient(to right, " + ", ".join(
        f"{color} {stop * 100:g}%" for stop, color in VALUE_SCALE) + ")"


def css_variables():
    return {"--series-one": SERIES[0], "--series-two": SERIES[1],
            "--quantity-gradient": gradient(), "--chart-context": CONTEXT}
