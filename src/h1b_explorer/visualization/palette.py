"""Shared semantic colors for figures, map payloads and CSS legends."""

SERIES = ("#0072B2", "#D55E00")
VALUE_SCALE = [[0, "#A9D7F2"], [.25, "#54A5D5"], [.5, "#0072B2"],
               [.75, "#005084"], [1, "#082F49"]]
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
