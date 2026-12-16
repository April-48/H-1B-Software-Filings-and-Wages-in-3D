// Deployment adapter: serve Dash's two bootstrap documents from static JSON.
// The store, layout, map controls and selection events are shared with Dash.
(() => {
  "use strict";
  const root = JSON.parse(document.getElementById("_dash-config").textContent).requests_pathname_prefix;
  const version = document.querySelector('meta[name="atlas-version"]').content;
  const nativeFetch = window.fetch.bind(window);
  window.fetch = (request, options) => {
    const url = new URL(typeof request === "string" ? request : request.url || request.href, location.href);
    if (url.origin === location.origin && [root + "_dash-layout", root + "_dash-dependencies"].includes(url.pathname)) {
      url.pathname += ".json";
      url.searchParams.set("v", version);
      return nativeFetch(request instanceof Request ? new Request(url, request) : url, options);
    }
    return nativeFetch(request, options);
  };
  const {queryEngine, fmt, percent, money, byCases} = AtlasData;
  const dc = window.dash_clientside = window.dash_clientside || {};
  const triggered = () => dc.callback_context.triggered[0]?.prop_id.split(".")[0];
  const h = (type, children, props = {}) => ({type, namespace: "dash_html_components", props: {...props, children}});
  const div = (children, className) => h("Div", children, {className});
  const strong = text => h("Strong", text);
  const span = text => h("Span", text);
  const td = text => h("Td", text);
  const header = cells => h("Thead", h("Tr", cells.map(c => h("Th", c, {scope: "col"}))));
  const button = (key, selected, content, attrs = {}) => h("Button", content, {
    type: "button", "data-city-id": key, className: "city-rank-action",
    "aria-pressed": String(selected.includes(key)), ...attrs
  });
  let db, engine;
  function summary(catalog, selected) {
    const index = new Map(catalog.map(c => [c.city_id, c]));
    const rows = selected.length ? selected.map(id => index.get(id) || {city_id: id, cases: 0,
      city_label: db.places.find(c => c[0] === id)?.[1] || id}) : catalog.slice(0, 5);
    if (!rows.length) return h("P", "No cities match the current filters.");
    const max = Math.max(1, ...rows.map(r => r.cases));
    return [div(["City", "Cases", "Median pay"].map(span), "summary-labels"), ...rows.map((row, i) => {
      const n = row.cases;
      const note = [(row.located_cases < n ? fmt(row.located_cases) + " mapped" : ""),
        (n && n < 10 ? "n < 10" : "")].filter(Boolean).join(" · ");
      const label = (selected.length ? "ABCD"[i] + " · " : "") + row.city_label;
      return button(row.city_id, selected, [
        span([strong(label), note ? h("Small", note) : null]), span(fmt(n)), span(money(row.median_wage)),
        h("Span", selected.length ? "×" : "+", {className: "row-action"}),
        h("I", null, {style: {width: 100 * n / max + "%"}})
      ], {className: "city-rank-action summary-item", "aria-label": (selected.length ? "Remove " : "Add ") +
        row.city_label + " · " + fmt(n) + " cases · " + money(row.median_wage) + " median"});
    })];
  }
  function rankings(rows, order, min, selected) {
    const eligible = (rows || []).filter(r => r.cases >= (min || 1))
      .sort((a, b) => (order === "pay" && b.median_wage - a.median_wage) || byCases(a, b)).slice(0, 10);
    if (!eligible.length) return h("P", "Lower the minimum or broaden your filters.", {className: "ranking-empty"});
    return h("Table", [h("Caption", "Top cities under current employer and pay filters. Unlocated cities are included."),
      header(["City", "Cases", "Median pay", "Compare"]), h("Tbody", eligible.map(c => {
        const i = selected.indexOf(c.city_id);
        const text = i < 0 ? "+ Add" : "Remove " + "ABCD"[i];
        const tag = !c.located_cases ? "Unlocated" : c.cases < 10 ? "Small sample · n < 10" : "";
        return h("Tr", [td([strong(c.city_label), tag ? h("Small", tag) : null]), td(fmt(c.cases)),
          td(money(c.median_wage)), td(button(c.city_id, selected, text, {
            disabled: i < 0 && selected.length >= 4, "aria-label": text + " · " + c.city_label}))]);
      }))], {className: "city-ranking-table"});
  }
  function pairedTable(groups) {
    return h("Table", [header(["City / scope", "All · lower", "Complete ranges", "Paired · lower", "Paired · midpoint", "Paired · upper"]),
      h("Tbody", groups.map(({scope, n, paired: p, box}) => {
        const ratio = n ? p.paired / n : 0;
        return h("Tr", [h("Th", scope, {scope: "row"}), td(money(box.median)),
          td([span(n ? fmt(p.paired) + " of " + fmt(n) + " (" + percent(ratio) + ")" : "No cases"),
            div(h("I", null, {style: {width: 100 * ratio + "%"}}), "coverage-track")]),
          td(money(p.lower_median)), td(money(p.midpoint_median)), td(money(p.upper_median))]);
      }))], {"aria-label": "Wage medians and coverage of complete ranges"});
  }
  function insights(v) {
    const byPay = [...v.filled].sort((a, b) => a.box.median - b.box.median);
    const volume = [...v.filled].sort((a, b) => b.n - a.n);
    const lead = volume[0], high = byPay.at(-1), low = byPay[0], first = v.catalog[0];
    let headline;
    if (!lead) headline = "No matching filings. Broaden the filters or change your city selection.";
    else if (!v.selected.length) headline = first.cases === v.catalog[1]?.cases ?
      "Several cities share the highest filing count (" + fmt(first.cases) + ")." :
      first.city_label + " leads with " + fmt(first.cases) + " filings and a median annual lower bound of " + money(first.median_wage) + ".";
    else if (byPay.length !== v.selected.length) headline = byPay.length + " of " + v.selected.length + " selected cities have filings under these filters.";
    else if (byPay.length === 1) headline = lead.scope + " has " + fmt(lead.n) + " filings with a median annual lower bound of " + money(lead.box.median) + ".";
    else if (byPay.length === 2) headline = (lead.n === volume[1].n ? "Both cities have the same filing count." :
      lead.scope + " has " + percent(lead.n / volume[1].n - 1) + " more filings than " + volume[1].scope + ".") +
      (high.box.median === low.box.median ? " The median lower bounds are equal." :
      " " + high.scope + " has a " + money(high.box.median - low.box.median) + " higher median wage lower bound.");
    else headline = "Across " + byPay.length + " cities, median wage lower bounds range from " +
      money(low.box.median) + " to " + money(high.box.median) + ".";
    if (v.filled.some(g => g.n < 10)) headline += " Small sample (n < 10).";
    const cards = v.filled.map(g => h("Article", [h("Span", g.scope, {className: "insight-scope"}),
      h("H3", "Middle 50% of reported lower bounds"), h("Strong", money(g.box.q1) + "–" + money(g.box.q3), {className: "insight-value"}),
      h("P", fmt(g.n) + " filings from " + fmt(g.firms.size) + " employer names. " + percent(g.paired.paired / g.n) + " include complete ranges.")
    ], {className: "insight-card"}));
    return [strong(headline), cards.length ? h("Details", [h("Summary", "More findings"), div(cards, "insight-grid")]) : null];
  }
  const metric = (label, value, note) => div([h("P", label, {className: "metric-label"}),
    h("Strong", value, {className: "metric-value"}), h("P", note, {className: "metric-context"})], "metric");
  function update(dataset, employer, min, max, chosen, range, basis, cutoff, measure) {
    const unchanged = Array(25).fill(dc.no_update);
    if ((min != null && min < 0) || (max != null && max < 0) || (max != null && min != null && max < min)) {
      unchanged[9] = "Check your minimum and maximum annual pay. Previous valid results remain visible.";
      return unchanged;
    }
    const v = engine.explore(chosen, employer, min, max);
    const c = AtlasCharts(db, v), s = v.summary;
    const metrics = [metric("Unique LCA cases", fmt(s.cases), "Current employer and pay filters"),
      metric("Median annual pay", money(s.median_wage), "Reported lower bound · USD"),
      metric("Employer legal names", fmt(s.employers), "Standardized names"),
      metric("Worksite cities", fmt(s.cities), "First worksite · city and state")];
    const cover = s.cases ? [strong(percent(s.located / s.cases) + " mapped"),
      span(fmt(s.located) + " of " + fmt(s.cases) + " cases")] : [strong("Map coverage: no cases"), span("Broaden your filters.")];
    const pay = [min == null ? "" : "at least " + money(min), max == null ? "" : "at most " + money(max)].filter(Boolean);
    const filters = "Employer: " + (employer || "All employers") + " · Annual pay: " + (pay.join("; ") || "Any");
    const label = (chosen.length ? "Selected cities" : "National comparison") + " · " + v.scopes.join(" vs ") +
      " · " + fmt(v.total) + " cases" + (employer ? " · " + employer : "") + (pay.length ? " · Pay-filtered distribution" : "");
    const known = basis === "known";
    const notes = v.filled.map(g => h("P", g.scope + ": N/A " + fmt(g.levels[4]) + "/" + fmt(g.n) +
      " (" + percent(g.levels[4] / g.n) + ") · known I–IV " + fmt(g.n - g.levels[4]) + ". " +
      (known ? "Percentages use known cases only." : "Percentages use all cases.")));
    const mix = employer ? [] : v.filled.map(g => h("P", [strong(g.scope), span(fmt(g.firms.size) + " legal names"),
      strong("Top 10 · " + percent(g.mark.top_ten_share))]));
    const [scatter, scatterNote] = c.scatter(cutoff);
    const [paired, title] = c.sensitivity();
    const results = [metrics, c.employers(), c.boxes(range === "full"), c.levels(known), v.map, label, cover,
      summary(v.catalog, chosen), [span(money(db.limits.low)), span(money(db.limits.high))], "", insights(v), v.catalog,
      filters, !employer, !pay.length, paired, pairedTable(v.groups), notes, dataset, title,
      chosen.length ? "Selected cities" : "Leading cities by filings", c.mix(measure), mix, scatter, scatterNote];
    const changes = dc.callback_context.triggered || [];
    const only = {"wage-range": [2], "level-basis": [3, 17], "scatter-min": [23, 24], "concentration-basis": [21]}[triggered()];
    if (changes.length === 1 && only) {
      for (const k of only) unchanged[k] = results[k];
      return unchanged;
    }
    return results;
  }
  function select(click, rank, scatter, clear, reset, dataset, ...args) {
    // The report link sets the initial view only. Reset and Clear stay available.
    const source = triggered();
    const initial = new URLSearchParams(location.search).get("compare") === "four";
    const id = source || (initial ? "demo-national" : null);
    if (!id) return Array(4).fill(dc.no_update);
    const previous = args.at(-1) || [];
    let chosen = [...previous], message = "", cmd = null;
    if (Object.hasOwn(db.demos, id)) {
      chosen = [...db.demos[id]];
      cmd = {mode: db.regions.includes(id) ? "3d" : "2d", cities: chosen, event: id + "-" + (dc.callback_context.triggered[0]?.value ?? "initial")};
    } else if (["clear-cities", "reset", "dataset"].includes(id) || (id === "map-click" && click?.clear)) chosen = [];
    else {
      const key = id === "city-scatter" ? scatter?.points?.[0]?.customdata?.[0] : (id === "rank-pick" ? rank : click)?.city_id;
      if (!key) return Array(4).fill(dc.no_update);
      if (chosen.includes(key)) chosen = chosen.filter(k => k !== key);
      else if (chosen.length >= 4) message = "Four cities are selected. Remove one before adding another.";
      else chosen.push(key);
    }
    return [chosen, message, !chosen.length, cmd];
  }
  function controls() {
    const id = triggered(), keep = Array(10).fill(dc.no_update);
    if (id === "clear-employer") { keep[0] = null; return keep; }
    if (id === "clear-pay") { keep[1] = keep[2] = null; return keep; }
    return [id === "demo-google" ? "GOOGLE LLC" : null, null, null, "us", 1, 1, "focus", "all", 100, "share"];
  }
  function options(search, dataset, selected) {
    const part = (search || "").slice(0, 200).toLowerCase();
    const rows = db.employers.filter(([name]) => name === selected || name.toLowerCase().includes(part));
    rows.sort(([a], [b]) => Number(b === selected) - Number(a === selected));
    return rows.slice(0, 60).map(([name, n]) => ({label: name + " (" + fmt(n) + ")", value: name}));
  }
  dc.atlas = {
    dataset_metadata: (id, ready) => [db.period, db.description, ...Object.keys(db.demos).map(() => id !== ready)],
    city_rankings: rankings, employer_options: options, select_cities: select, change_controls: controls,
    update_view: update, map: (...args) => window.h1bMap.update(...args)
  };
  // Load the data before creating Dash's store, so even the initial query is synchronous.
  window.atlasReady = nativeFetch(root + "snapshot.json?v=" + version).then(response => {
    if (!response.ok) throw Error("Could not load H-1B records.");
    return response.json();
  }).then(data => { db = data; engine = queryEngine(db); }).catch(err => {
    document.getElementById("react-entry-point").textContent = "The H-1B dataset could not load. Check the connection and reload this page.";
    throw err;
  });
})();
