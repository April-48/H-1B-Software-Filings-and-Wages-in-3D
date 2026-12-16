"""Shared semantic colors for figures, map payloads and CSS legends."""

from plotly.colors import get_colorscale

SERIES = ("#0072B2", "#D55E00", "#009E73", "#CC79A7")
LEVEL_SCALE = [[0, "#faf7fc"], [.25, "#ddd2e9"], [.5, "#b49acb"], [.75, "#80549f"], [1, "#4b1d6b"]]
UNKNOWN_SCALE = [[0, "#e5e7eb"], [1, "#e5e7eb"]]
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


def contrast_text(channels):
    """Pick the higher-contrast label for an opaque sRGB fill (channels in [0, 1])."""
    linear = [c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in channels]
    luminance = sum(c * w for c, w in zip(linear, (.2126, .7152, .0722), strict=True))
    return "#ffffff" if 1.05 / (luminance + .05) > (luminance + .05) / .05 else "#000000"


def gradient():
    return "linear-gradient(to right, " + ", ".join(
        f"{color} {stop * 100:g}%" for stop, color in VALUE_SCALE) + ")"


def css_variables():
    return {"--series-one": SERIES[0], "--series-two": SERIES[1],
            "--series-three": SERIES[2], "--series-four": SERIES[3],
            "--quantity-gradient": gradient(), "--chart-context": CONTEXT,
            "--level-gradient": "linear-gradient(to right, " + ", ".join(
                f"{color} {stop * 100:g}%" for stop, color in LEVEL_SCALE) + ")"}
