// Browser equivalent of the read-only DuckDB queries, with no case identifiers.
(() => {
  "use strict";
  const numeric = (a, b) => a - b;
  const alphabetical = (a, b) => (a > b) - (a < b);
  const fmt = n => n.toLocaleString("en-US");
  const money = n => Number.isFinite(n) ? "$" + fmt(Math.round(n)) : "—";
  const percent = x => (x * 100).toFixed(1) + "%";
  const rgb = hex => hex.slice(1).match(/../g).map(x => parseInt(x, 16));
  const sum = values => values.reduce((a, b) => a + b, 0);
  const median = values => quantile(values.sort(numeric), .5);
  function quantile(sorted, p) {
    if (!sorted.length) return null;
    const i = (sorted.length - 1) * p, lo = Math.floor(i);
    return sorted[lo] + (sorted[Math.ceil(i)] - sorted[lo]) * (i - lo);
  }
  function group(rows, key) {
    const map = new Map();
    for (const row of rows) {
      const id = key(row);
      if (!map.has(id)) map.set(id, []);
      map.get(id).push(row);
    }
    return map;
  }
  function ramp(scale, p) {
    const t = Math.min(1, Math.max(0, p));
    const i = Math.max(1, scale.findIndex(([x]) => x >= t));
    const [x, a] = scale[i - 1], [y, b] = scale[i];
    return a.map((v, c) => Math.round(v + (b[c] - v) * (t - x) / (y - x)));
  }
  const byCases = (a, b) => b.cases - a.cases || alphabetical(a.city_id || a.state, b.city_id || b.state);
  const wages = rows => rows.map(r => r[2]);
  const employerCount = rows => new Set(rows.map(r => r[1])).size;
  function queryEngine(db) {
    const {places, employers, limits, colors} = db;
    const cityIds = new Map(places.map(([key], i) => [key, i]));
    const employerIds = new Map(employers.map(([name], i) => [name, i]));
    const states = places.map(([key]) => key.split("|")[0]);
    const shade = v => ramp(db.scale, (v - limits.low) / (limits.high - limits.low));
    let cache;
    function filter(employer, min, max) {
      const signature = JSON.stringify([employer, min, max]);
      if (cache?.signature === signature) return cache;
      const eid = employerIds.get(employer);
      // The input is wage-sorted. Filtering and grouping preserve this ordering.
      const rows = db.cases.filter(r => (!employer || r[1] === eid) &&
        (min == null || r[2] >= min) && (max == null || r[2] <= max));
      const groups = group(rows, r => r[0]), catalog = [], mapped = [], stateRows = [];
      for (const [id, city] of groups) {
        const [city_id, city_label, latitude, longitude] = places[id];
        const local = city.filter(r => r[5]);
        const mark = {city_id, city_label, cases: city.length, employers: employerCount(city),
          median_wage: quantile(wages(city), .5), located_cases: local.length};
        catalog.push(mark);
        if (local.length) {
          const median_wage = quantile(wages(local), .5);
          mapped.push({city_id, city_label, latitude, longitude, median_wage, cases: local.length,
            employers: employerCount(local), color: shade(median_wage), comparison_cases: city.length,
            small_sample: local.length < 10, unmapped_cases: city.length - local.length});
        }
      }
      const located = rows.filter(r => r[5]);
      for (const [state, records] of group(located, r => states[r[0]])) {
        const median_wage = quantile(wages(records), .5);
        stateRows.push({state, median_wage, cases: records.length, color: shade(median_wage),
          cities: new Set(records.map(r => r[0])).size, employers: employerCount(records), small_sample: records.length < 10});
      }
      const summary = {cases: rows.length, located: located.length, cities: catalog.length,
        employers: employerCount(rows), median_wage: quantile(wages(rows), .5)};
      cache = {signature, rows, groups, summary, catalog: catalog.sort(byCases),
        states: stateRows.sort(byCases), mapped: mapped.sort(byCases)};
      return cache;
    }
    function describe(rows, scope, slot, key, employer) {
      const n = rows.length, values = wages(rows);
      const q1 = quantile(values, .25), q3 = quantile(values, .75), median_wage = quantile(values, .5);
      const radius = 1.5 * (q3 - q1);
      const outside = values.filter(v => v < q1 - radius || v > q3 + radius);
      const box = {scope, n, minimum: values[0], maximum: values.at(-1), q1, median: median_wage, q3,
        lower_fence: values.find(v => v >= q1 - radius),
        upper_fence: values.findLast(v => v <= q3 + radius), outlier_count: outside.length};
      const levels = db.levels.map(() => 0);
      let mapped_cases = 0;
      for (const row of rows) { levels[row[4]]++; mapped_cases += row[5]; }
      const pairs = rows.filter(r => r[3] != null);
      const paired = {scope, total: n, paired: pairs.length, lower_median: quantile(wages(pairs), .5),
        midpoint_median: median(pairs.map(r => (r[2] + r[3]) / 2)), upper_median: median(pairs.map(r => r[3]))};
      const firms = group(rows, r => r[1]);
      const ranks = [...firms.values()].map(v => v.length).sort((a, b) => b - a);
      const top = sum(ranks.slice(0, 10));
      const mix = [ranks[0] || 0, sum(ranks.slice(1, 5)), sum(ranks.slice(5, 10)), n - top];
      const mark = {city_id: key, label: scope, cases: n, median_wage, color: colors[slot],
        employer_count: firms.size, largest_employer: employer || !n ? null : ranks[0],
        top_ten: employer || !n ? null : top, top_ten_share: employer || !n ? null : top / n,
        na_cases: levels.at(-1), paired_cases: paired.paired, paired_lower: paired.lower_median,
        paired_midpoint: paired.midpoint_median, paired_upper: paired.upper_median,
        mapped: !!mapped_cases, mapped_cases, unmapped_cases: n - mapped_cases, small_sample: n > 0 && n < 10};
      return {scope, slot, n, levels, paired, box, firms, mix, mark,
        outliers: outside.length > 200 ? outside.slice(0, 100).concat(outside.slice(-100)) : outside};
    }
    function explore(chosen = [], employer = null, min = null, max = null) {
      const current = filter(employer, min, max);
      const selected = chosen.filter(key => cityIds.has(key));
      const groups = selected.length ? selected.map((key, i) => {
        const id = cityIds.get(key);
        return describe(current.groups.get(id) || [], places[id][1], i, key, employer);
      }) : [describe(current.rows, "United States", 0, null, employer)];
      const filled = groups.filter(g => g.n);
      const total = sum(groups.map(g => g.n)), counts = new Map();
      for (const g of groups) for (const [id, records] of g.firms)
        counts.set(id, (counts.get(id) || 0) + records.length);
      const ids = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a) ||
        alphabetical(employers[a][0], employers[b][0])).slice(0, 10);
      const ranking = groups.flatMap(g => ids.filter(i => g.firms.has(i)).map(i => ({
        scope: g.scope, employer: employers[i][0], cases: g.firms.get(i).length,
        median_wage: quantile(wages(g.firms.get(i)), .5)})));
      const rows = selected.length ? groups.map(g => g.mark) : [];
      let summary = "Select a second city to compare exact filing counts.";
      if (rows.length > 2) summary = rows.length + " cities · " + fmt(total) + " cases under current filters.";
      if (rows.length === 2) {
        const [a, b] = [...rows].sort((x, y) => y.cases - x.cases);
        summary = !a.cases ? "No cases in either city." : !b.cases ? a.label + " has " + fmt(a.cases) + " cases. " + b.label + " has none." :
          a.cases === b.cases ? "Both cities have " + fmt(a.cases) + " filings." :
          a.label + " has " + fmt(a.cases - b.cases) + " more filings than " + b.label + " (+" + percent(a.cases / b.cases - 1) + ").";
      }
      const comparison = {rows, axis_max: Math.max(0, ...rows.map(r => r.cases)), summary,
        metadata: {...db.metadata, employer, wage_min: min, wage_max: max}};
      const cities = current.mapped.map(r => {
        const slot = selected.indexOf(r.city_id);
        return {...r, selected: slot >= 0, selection_index: slot, comparison_color: slot >= 0 ? rgb(colors[slot]) : null};
      });
      const map = {cities, states: current.states, comparison, context_color: db.context,
        dataset_id: db.metadata.dataset_id, color_low: limits.low, color_high: limits.high,
        max_cases: db.maxCity, max_state_cases: db.maxState};
      return {selected, groups, filled, total, employer, catalog: current.catalog, summary: current.summary,
        scopes: groups.map(g => g.scope), map, ranking, firms: ids.map(i => employers[i][0])};
    }
    return {explore};
  }
  globalThis.AtlasData = {queryEngine, median, fmt, money, percent, rgb, ramp, sum, byCases};
})();
