/* Local visual focus: no case filtering, axis changes, or network queries on hover. */
(function () {
  "use strict";
  const chartIds = ["employer-chart", "wage-chart", "level-chart"];
  const mounted = new WeakMap();
  const controllers = new Map();
  const integer = new Intl.NumberFormat("en-US");
  const dollars = new Intl.NumberFormat("en-US", {style: "currency", currency: "USD", maximumFractionDigits: 0});
  const money = value => Number.isFinite(value) ? dollars.format(value) : "—";
  const key = focus => focus ? JSON.stringify([focus.kind, focus.value, focus.level || ""]) : "";

  function pointFocus(data, point) {
    const trace = data[point?.curveNumber];
    if (!trace?.meta) return null;
    const meta = trace.meta;
    if (meta.kind === "employer") {
      const index = Array.isArray(point.pointNumber) ? point.pointNumber[0] : point.pointNumber;
      const row = point.customdata || trace.customdata?.[index];
      return row?.[0] ? {kind: "employer", value: row[0]} : null;
    }
    if (meta.kind === "level") return {kind: "level", value: meta.scope, level: meta.level};
    return {kind: "scope", value: meta.scope,
      outlier: meta.kind === "outlier" ? point.y : null};
  }

  function focusPlan(data, focus) {
    const indices = data.map((_, index) => index);
    if (data[0]?.type === "bar") {
      const opacity = data.map(trace => (trace.customdata || []).map(row =>
        !focus || (focus.kind === "scope" ? trace.meta?.scope === focus.value : row[0] === focus.value) ? 1 : .2));
      const width = data.map((trace, index) => opacity[index].map(alpha => focus && alpha === 1 ? 1.8 : 0));
      return {indices, update: {"marker.opacity": opacity, "marker.line.width": width, "marker.line.color": "#183d33"}};
    }
    if (data[0]?.type === "heatmap") {
      const colorscale = data.map(trace => {
        const base = trace.meta.base_scale;
        if (!focus || (trace.meta.scope === focus.value && trace.meta.level === focus.level)) return base;
        return base.map(([stop, color]) => [stop, `rgb(${[1, 3, 5].map(index => Math.round(parseInt(color.slice(index, index + 2), 16) * .25 + 255 * .75)).join(",")})`]);
      });
      // Fade cell backgrounds while keeping every numerical label fully legible.
      const textColor = data.map(trace => !focus || (trace.meta.scope === focus.value && trace.meta.level === focus.level)
        ? (trace.meta.base_text_color || "#183d33") : "#183d33");
      return {indices, update: {colorscale, opacity: data.map(() => 1), "textfont.color": textColor}};
    }
    const opacity = data.map(trace => !focus || (trace.meta?.scope === focus.value
      && (focus.kind !== "level" || trace.meta?.level === focus.level)) ? 1 : .2);
    const update = {opacity};
    if (data.some(trace => trace.type === "box")) update["line.width"] = opacity.map(alpha => focus && alpha === 1 ? 3 : 1.5);
    return {indices, update};
  }

  function mount(plot, id) {
    const detail = document.getElementById(`${id}-detail`);
    const select = document.getElementById(`${id}-focus`);
    const clear = document.getElementById(`${id}-clear`);
    if (!detail || !select || !clear) return;
    let meta = {};
    let revision = "";
    let pinned = null;
    let hovering = null;
    let options = new Map();
    let frame = null;
    let painting = false;
    let pending = false;
    plot.tabIndex = 0;
    plot.setAttribute("aria-label", "Interactive chart. Hover to preview, click to pin, or use the Highlight control below. Escape clears the highlight.");

    function node(tag, text, className) {
      const result = document.createElement(tag);
      if (text !== undefined) result.textContent = text;
      if (className) result.className = className;
      return result;
    }
    function cells(items) {
      const list = node("dl", undefined, "plot-detail-metrics");
      for (const [label, value] of items) {
        const item = node("div");
        item.append(node("dt", label), node("dd", value));
        list.appendChild(item);
      }
      return list;
    }
    function render(focus) {
      select.value = key(pinned);
      clear.disabled = !pinned;
      detail.dataset.focusKey = key(focus);
      detail.dataset.pinned = String(Boolean(pinned));
      const content = [node("p", hovering ? "Preview · click to keep" : pinned ? "Selected · Clear restores all" : "All data", "plot-detail-state")];
      const records = meta.records || [];
      if (!focus && !(meta.kind === "wage" && records.length === 1)) {
        content.push(node("p", records.length ? "Hover a mark for details. Click it to keep the highlight, or choose an item above." : "No data under the current filters."));
      } else if (meta.kind === "employer") {
        const rows = records.filter(row => focus.kind === "scope" ? row.scope === focus.value : row.employer === focus.value);
        content.push(node("strong", focus.value, "plot-detail-title"));
        if (focus.kind === "employer") {
          for (const scope of meta.scopes || []) {
            const row = rows.find(item => item.scope === scope);
            content.push(cells([[scope, `${integer.format(row?.cases || 0)} cases`], ["Median reported annual pay", money(row?.median_wage)]]));
          }
          if (pinned && key(pinned) === key(focus)) {
            const filter = node("button", "Filter this employer", "plot-filter-action");
            filter.type = "button";
            filter.addEventListener("click", () => {
              if (pinned?.kind === "employer") window.dash_clientside.set_props("employer", {value: pinned.value});
            });
            content.push(filter);
          }
        } else content.push(node("p", "This city's employer series is highlighted. All other series remain visible in a lighter color."));
      } else if (meta.kind === "wage") {
        const row = records.find(item => item.scope === focus?.value) || records[0];
        if (row) {
          content.push(node("strong", row.scope, "plot-detail-title"));
          const values = [["Cases", integer.format(row.n)], ["Median", money(row.median)],
            ["Q1 · 25th percentile", money(row.q1)], ["Q3 · 75th percentile", money(row.q3)],
            ["Lower whisker", money(row.lower_fence)], ["Upper whisker", money(row.upper_fence)]];
          if (Number.isFinite(focus?.outlier)) values.unshift(["Hovered outlier", money(focus.outlier)]);
          content.push(cells(values));
          content.push(node("p", `${meta.full_range ? "Full" : "Focused"} display · ${integer.format(row.outlier_count)} outlier cases. Full sample range: ${money(row.minimum)}–${money(row.maximum)}. Whiskers are the observed values within 1.5×IQR; they are not the full-sample minimum and maximum.`, "plot-detail-note"));
        }
      } else if (meta.kind === "level" && focus) {
        const row = records.find(item => item.scope === focus.value && item.wage_level === focus.level);
        const total = records.filter(item => item.scope === focus.value).reduce((sum, item) => sum + item.cases, 0);
        content.push(node("strong", `${focus.value} · Level ${focus.level}`, "plot-detail-title"));
        content.push(cells([["Cases", integer.format(row?.cases || 0)], ["Share of city", `${(row?.percent || 0).toFixed(1)}%`], ["City total, including N/A", integer.format(total)]]));
      }
      detail.replaceChildren(...content);
    }

    function schedule() {
      if (frame !== null) return;
      frame = requestAnimationFrame(async () => {
        frame = null;
        if (painting) {pending = true; return;}
        const focus = hovering || pinned;
        render(focus);
        const plan = focusPlan(plot.data || [], focus);
        if (!plan.indices.length) return;
        painting = true;
        try { await window.Plotly.restyle(plot, plan.update, plan.indices); }
        finally {
          painting = false;
          if (JSON.stringify(plot.layout?.meta || {}) !== revision) refresh();
          if (pending) {pending = false; schedule();}
        }
      });
    }
    function refresh() {
      if (painting) return;
      meta = plot.layout?.meta || {};
      const next = JSON.stringify(meta);
      if (next !== revision) {
        revision = next;
        pinned = hovering = null;
        options = new Map();
        const records = meta.records || [];
        if (meta.kind === "employer") {
          records.forEach(row => options.set(key({kind: "employer", value: row.employer}), {kind: "employer", value: row.employer}));
          if ((meta.scopes || []).length > 1) meta.scopes.forEach(scope => options.set(key({kind: "scope", value: scope}), {kind: "scope", value: scope}));
        } else if (meta.kind === "wage") records.forEach(row => options.set(key({kind: "scope", value: row.scope}), {kind: "scope", value: row.scope}));
        else if (meta.kind === "level") (plot.data || []).forEach(trace => {
          if (trace.meta?.kind !== "level") return;
          const focus = {kind: "level", value: trace.meta.scope, level: trace.meta.level};
          options.set(key(focus), focus);
        });
        const none = node("option", "None · show all");
        none.value = "";
        const choices = [none];
        for (const [value, focus] of options) {
          const option = node("option", `${focus.value}${focus.level ? ` · Level ${focus.level}` : ""}`);
          option.value = value;
          choices.push(option);
        }
        select.replaceChildren(...choices);
        select.disabled = !options.size;
        render(null);
      } else if (pinned) schedule();
    }
    plot.on("plotly_hover", event => {
      const next = pointFocus(plot.data || [], event.points?.[0]);
      if (JSON.stringify(next) === JSON.stringify(hovering)) return;
      hovering = next;
      schedule();
    });
    plot.on("plotly_unhover", () => {if (hovering) {hovering = null; schedule();}});
    plot.on("plotly_click", event => {
      const next = pointFocus(plot.data || [], event.points?.[0]);
      pinned = key(next) === key(pinned) ? null : next;
      hovering = null;
      schedule();
    });
    plot.on("plotly_legendclick", event => {
      const scope = plot.data[event.curveNumber]?.meta?.scope;
      if (scope) {const next = {kind: "scope", value: scope}; pinned = key(pinned) === key(next) ? null : next; hovering = null; schedule();}
      return false;
    });
    plot.on("plotly_legenddoubleclick", () => false);
    plot.on("plotly_afterplot", refresh);
    select.addEventListener("change", () => {pinned = options.get(select.value) || null; hovering = null; schedule();});
    clear.addEventListener("click", () => {pinned = hovering = null; schedule();});
    plot.addEventListener("keydown", event => {if (event.key === "Escape") {pinned = hovering = null; schedule();}});
    mounted.set(plot, true);
    controllers.set(id, () => {pinned = hovering = null; schedule();});
    refresh();
  }

  function bindAll() {
    for (const id of chartIds) {
      const plot = document.querySelector(`#${id} .js-plotly-plot`);
      if (plot && typeof plot.on === "function" && !mounted.has(plot)) mount(plot, id);
    }
  }
  window.h1bChartFocus = {focusPlan, pointFocus};
  if (typeof document !== "undefined") {
    let queued = false;
    const watch = () => {
      const observer = new MutationObserver(() => {
        if (!queued) {queued = true; requestAnimationFrame(() => {queued = false; bindAll();});}
      });
      observer.observe(document.body, {childList: true, subtree: true});
      const reset = event => {
        if (event.target.closest("#reset")) controllers.forEach(clear => clear());
      };
      document.addEventListener("click", reset);
      bindAll();
      window.addEventListener("beforeunload", () => {observer.disconnect(); document.removeEventListener("click", reset);});
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watch, {once: true});
    else watch();
  }
})();
