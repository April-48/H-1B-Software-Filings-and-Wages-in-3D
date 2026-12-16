"""Scoped, descriptive findings derived only from existing case aggregates."""


def view_insights(result: dict, small_sample_n: int = 10) -> list[dict]:
    cards = []
    located = result["summary"]["located"]
    if result["cities"] and located:
        leader = max(result["cities"], key=lambda city: city["cases"])
        ties = sum(city["cases"] == leader["cases"] for city in result["cities"])
        note = f"{leader['cases'] / located:.1%} of the {located:,} located cases. Unmatched places are excluded from this geographic comparison."
        if ties > 1:
            note += f" Tied with {ties - 1} other mapped cities."
        if leader["cases"] < small_sample_n:
            note += f" Small sample: fewer than {small_sample_n} cases."
        cards.append(dict(scope="Mapped cities · employer/pay filters", title=f"{leader['city_label']} leads mapped filings",
                          value=f"{leader['cases']:,} cases",
                          note=note))
    scopes = result["scopes"]
    scope = " vs ".join(scopes)
    total = result["detail_cases"]
    if total and result.get("filters", {}).get("employer"):
        all_cases = result["summary"]["cases"]
        if scope != "United States" and all_cases:
            cards.append(dict(scope=scope, title="Selected cities' share of filtered filings",
                              value=f"{total / all_cases:.1%}",
                              note=f"{total:,} of {all_cases:,} cases under the current employer/pay filters. The denominator includes unmatched places."))
        else:
            cards.append(dict(scope=scope, title="Selected employer's city footprint",
                              value=f"{result['summary']['cities']:,} cities",
                              note="Distinct first-worksite city/state labels under the current pay filters, including unmatched places."))
    elif total and result["employer_order"]:
        top = sum(row["cases"] for row in result["ranking"])
        n = len(result["employer_order"])
        cards.append(dict(scope=scope, title=f"Top {n} legal {'entities' if n > 1 else 'entity'} share",
                          value=f"{top / total:.1%}",
                          note=f"{top:,} of {total:,} cases belong to these legal names. Related entities are not merged; this is not parent-company concentration."))
    boxes = {row["scope"]: row for row in result["boxes"]}
    selected = [boxes[name] for name in scopes if name in boxes]
    if len(selected) > 2:
        low, high = sorted(selected, key=lambda row: row["median"])[::len(selected)-1]
        note = f"Among {len(selected)} nonempty selected cities, {low['scope']} reports the lowest median ({low['median']:,.0f} USD) and {high['scope']} the highest ({high['median']:,.0f} USD). This selected sample does not establish a national wage ranking."
        if min(row["n"] for row in selected) < small_sample_n:
            note += " At least one city has a small sample (n < 10)."
        cards.append(dict(scope=scope, title="Spread in selected-city medians", value=f"${high['median']-low['median']:,.0f}", note=note))
    elif len(selected) == 2:
        low, high = sorted(selected, key=lambda row: row["median"])
        difference = high["median"] - low["median"]
        note = (f"{high['scope']} has the higher reported median: ${high['median']:,.0f} vs ${low['median']:,.0f} in {low['scope']}. "
                "This is a descriptive comparison, not an adjusted pay estimate.")
        if difference == 0:
            note = f"Both cities report a median annual wage lower bound of ${low['median']:,.0f}."
        if min(row["n"] for row in selected) < small_sample_n:
            note += f" Small sample: at least one city has fewer than {small_sample_n} cases."
        cards.append(dict(scope=scope, title="Difference in city medians", value=f"${difference:,.0f}", note=note))
    elif selected:
        row = selected[0]
        note = f"The middle 50% of {row['scope']}'s {row['n']:,} reported annual wage lower bounds fall in this interval."
        if row["n"] < small_sample_n:
            note += f" Small sample: fewer than {small_sample_n} cases."
        cards.append(dict(scope=row["scope"], title="Middle 50% of reported pay",
                          value=f"${row['q1']:,.0f}–${row['q3']:,.0f}", note=note))
    if not cards:
        cards.append(dict(scope="Current filters", title="No cases in this view", value="—",
                          note="Broaden the employer or annual pay filters to explore the filings."))
    return cards
