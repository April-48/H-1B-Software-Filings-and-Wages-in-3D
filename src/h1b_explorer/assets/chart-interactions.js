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
  let activePopup = null;

  // Fit into one of four free strips around the selected marks. Clamping within
  // that strip (rather than the viewport alone) cannot push the card over a mark.
  function placePopup(exclusions, viewport, wanted) {
    const pad = 8, gap = 12;
    const visible = exclusions.filter(r => r.right > pad && r.left < viewport.width - pad
      && r.bottom > pad && r.top < viewport.height - pad);
    if (!visible.length) return null;
    const avoid = {left: Math.min(...visible.map(r => r.left)), right: Math.max(...visible.map(r => r.right)),
      top: Math.min(...visible.map(r => r.top)), bottom: Math.max(...visible.map(r => r.bottom))};
    const edge = {left: pad, right: viewport.width - pad, top: pad, bottom: viewport.height - pad};
    const strips = [{...edge, left: Math.max(pad, avoid.right + gap), side: "right"},
      {...edge, right: Math.min(edge.right, avoid.left - gap), side: "left"},
      {...edge, bottom: Math.min(edge.bottom, avoid.top - gap), side: "above"},
      {...edge, top: Math.max(pad, avoid.bottom + gap), side: "below"}];
    const clamp = (value, low, high) => Math.max(low, Math.min(value, high));
    const candidates = strips.filter(r => r.right > r.left && r.bottom > r.top).map(r => {
      const width = Math.min(wanted.width, r.right - r.left);
      const height = Math.min(wanted.height, r.bottom - r.top);
      const x = clamp((avoid.left + avoid.right - width) / 2, r.left, r.right - width);
      const y = clamp((avoid.top + avoid.bottom - height) / 2, r.top, r.bottom - height);
      const readability = Math.min(1, width / Math.min(200, wanted.width)) ** 2
        * Math.min(1, height / Math.min(140, wanted.height));
      return {x, y, width, height, side: r.side,
        score: readability * width * height / (wanted.width * wanted.height)};
    });
    return candidates.sort((a, b) => b.score - a.score)[0] || null;
  }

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

  function focusPlan(data, focus, palette) {
    const indices = data.map((_, index) => index);
    if (!indices.length) return {indices, update: {}};
    if (data[0]?.type === "bar") {
      const active = data.map(trace => (trace.customdata || []).map(row =>
        !focus || (focus.kind === "scope" ? trace.meta?.scope === focus.value : row[0] === focus.value)));
      const color = data.map((trace, index) => active[index].map(on => on ? trace.meta.base_color : palette.context));
      const width = active.map(rows => rows.map(on => focus && on ? 2.5 : 0));
      return {indices, update: {"marker.color": color, "marker.opacity": active.map(rows => rows.map(() => 1)),
        "marker.line.width": width, "marker.line.color": palette.outline}};
    }
    if (data[0]?.type === "heatmap") {
      const colorscale = data.map(trace => {
        const base = trace.meta.base_scale;
        if (!focus || (trace.meta.scope === focus.value && trace.meta.level === focus.level)) return base;
        return base.map(([stop]) => [stop, palette.context]);
      });
      // Fade cell backgrounds while keeping every numerical label fully legible.
      const textColor = data.map(trace => !focus || (trace.meta.scope === focus.value && trace.meta.level === focus.level)
        ? (trace.meta.base_text_color || "#183d33") : "#183d33");
      return {indices, update: {colorscale, opacity: data.map(() => 1), "textfont.color": textColor}};
    }
    const active = data.map(trace => !focus || trace.meta?.scope === focus.value);
    const colors = data.map((trace, index) => active[index] ? trace.meta.base_color : palette.context);
    const update = {opacity: data.map(() => 1), "marker.color": colors, "line.color": colors,
      fillcolor: data.map((trace, index) => active[index] ? trace.meta.base_fill : palette.context)};
    if (data.some(trace => trace.type === "box")) update["line.width"] = active.map(on => focus && on ? 3.5 : 2.2);
    return {indices, update};
  }

  function mount(plot, id) {
    const detail = document.getElementById(`${id}-detail`);
    const select = document.getElementById(`${id}-focus`);
    const clear = document.getElementById(`${id}-clear`);
    const popup = document.getElementById(`${id}-popup`);
    const close = document.getElementById(`${id}-close`);
    if (!detail || !select || !clear || !popup || !close) return;
    let meta = {};
    let revision = "";
    let pinned = null;
    let hovering = null;
    let options = new Map();
    let frame = null;
    let painting = false;
    let pending = false;
    let leaveTimer = null;
    let positionFrame = null;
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
    function activate() {
      activePopup = id;
      document.querySelectorAll(".plot-detail-popup").forEach(other => {if (other !== popup) other.hidden = true;});
    }
    function markBounds(focus) {
      const data = plot.data || [];
      const bounds = [];
      const add = element => {
        if (!element) return;
        const r = element.getBoundingClientRect();
        if (r.width && r.height) bounds.push({left: r.left, right: r.right, top: r.top, bottom: r.bottom});
      };
      if (meta.kind === "employer") {
        const groups = plot.querySelectorAll(".barlayer .trace.bars");
        data.filter(trace => trace.type === "bar").forEach((trace, index) => {
          const points = groups[index]?.querySelectorAll(".point path") || [];
          (trace.customdata || []).forEach((row, point) => {
            if (focus.kind === "scope" ? trace.meta.scope === focus.value : row[0] === focus.value) add(points[point]);
          });
        });
      } else if (meta.kind === "wage") {
        const groups = plot.querySelectorAll(".boxlayer .trace.boxes");
        data.filter(trace => trace.type === "box").forEach((trace, index) => {
          if (trace.meta.scope === focus.value) add(groups[index]);
        });
        // Outliers are part of the selected data too, including those outside
        // the focused axis: protect only their visible, clipped SVG marks.
        const scatter = plot.querySelectorAll(".scatterlayer .trace.scatter");
        data.filter(trace => trace.type === "scatter").forEach((trace, index) => {
          if (trace.meta.scope === focus.value) scatter[index]?.querySelectorAll(".point").forEach(add);
        });
      } else if (meta.kind === "level") {
        const area = plot.querySelector(".nsewdrag")?.getBoundingClientRect();
        const xs = plot.layout.xaxis.categoryarray, ys = plot.layout.yaxis.categoryarray;
        const col = xs.indexOf(focus.level), row = ys.indexOf(focus.value);
        if (area && col >= 0 && row >= 0) {
          const range = (axis, fallback) => Array.isArray(axis.range) && axis.range.every(Number.isFinite)
            ? axis.range : fallback;
          const xr = range(plot.layout.xaxis, [-.5, xs.length - .5]);
          const yr = range(plot.layout.yaxis, [ys.length - .5, -.5]);
          const x = value => area.left + area.width * (value - xr[0]) / (xr[1] - xr[0]);
          const y = value => area.bottom - area.height * (value - yr[0]) / (yr[1] - yr[0]);
          bounds.push({left: Math.min(x(col - .5), x(col + .5)), right: Math.max(x(col - .5), x(col + .5)),
            top: Math.min(y(row - .5), y(row + .5)), bottom: Math.max(y(row - .5), y(row + .5))});
        }
      }
      // Plotly can retain SVG outliers beyond a clipping path. They must not
      // enlarge the protected area beyond the actual plotting rectangle.
      const area = plot.querySelector(".nsewdrag")?.getBoundingClientRect();
      const clipped = area ? bounds.map(r => ({left: Math.max(area.left, r.left), right: Math.min(area.right, r.right),
        top: Math.max(area.top, r.top), bottom: Math.min(area.bottom, r.bottom)}))
        .filter(r => r.right > r.left && r.bottom > r.top) : bounds.slice();
      // Names and sample counts belong to the selected mark, too. Keep their
      // axis labels clear even when a horizontal bar has ample room to its left.
      bounds.length = 0;
      if (meta.kind === "employer") {
        const label = focus.value.length < 20 ? focus.value : `${focus.value.slice(0, 18)}…`;
        plot.querySelectorAll(".ytick").forEach(tick => {
          if (focus.kind === "scope" || tick.textContent === label) add(tick);
        });
      } else if (meta.kind === "wage") {
        plot.querySelectorAll(".xtick").forEach(tick => {if (tick.textContent.startsWith(focus.value)) add(tick);});
      } else if (meta.kind === "level") {
        plot.querySelectorAll(".xtick").forEach(tick => {if (tick.textContent === focus.level) add(tick);});
        plot.querySelectorAll(".ytick").forEach(tick => {if (tick.textContent === focus.value) add(tick);});
      }
      return [...clipped, ...bounds];
    }
    function positionPopup() {
      const focus = hovering || pinned;
      if (!focus || activePopup !== id || !plot.isConnected) {popup.hidden = true; return;}
      popup.hidden = false;
      popup.style.visibility = "hidden";
      popup.style.width = `${Math.min(300, window.innerWidth - 16)}px`;
      popup.style.maxHeight = `${Math.min(380, window.innerHeight - 16)}px`;
      const size = popup.getBoundingClientRect();
      const placement = placePopup(markBounds(focus), {width: window.innerWidth, height: window.innerHeight},
        {width: size.width, height: size.height});
      if (!placement) {popup.hidden = true; return;}
      popup.style.left = `${placement.x}px`;
      popup.style.top = `${placement.y}px`;
      popup.style.width = `${placement.width}px`;
      popup.style.maxHeight = `${placement.height}px`;
      popup.dataset.side = placement.side;
      popup.style.visibility = "visible";
    }
    function reposition() {
      if (positionFrame !== null) return;
      positionFrame = requestAnimationFrame(() => {positionFrame = null; positionPopup();});
    }
    function render(focus) {
      select.value = key(pinned);
      clear.disabled = !pinned;
      detail.dataset.focusKey = key(focus);
      detail.dataset.pinned = String(Boolean(pinned));
      const content = [node("p", hovering ? "Preview · click to keep" : pinned ? "Selected · Clear restores all" : "All data", "plot-detail-state")];
      const records = meta.records || [];
      if (!focus) {detail.replaceChildren(); popup.hidden = true; return;}
      if (meta.kind === "employer") {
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
      positionPopup();
    }

    function schedule() {
      if (frame !== null) return;
      frame = requestAnimationFrame(async () => {
        frame = null;
        if (painting) {pending = true; return;}
        const focus = hovering || pinned;
        render(focus);
        const plan = focusPlan(plot.data || [], focus, meta.palette);
        if (!plan.indices.length) return;
        painting = true;
        try { await window.Plotly.restyle(plot, plan.update, plan.indices); }
        finally {
          painting = false;
          positionPopup();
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
      clearTimeout(leaveTimer);
      const next = pointFocus(plot.data || [], event.points?.[0]);
      if (JSON.stringify(next) === JSON.stringify(hovering)) return;
      hovering = next;
      activate();
      schedule();
    });
    plot.on("plotly_unhover", () => {
      leaveTimer = setTimeout(() => {hovering = null; schedule();}, 150);
    });
    plot.on("plotly_click", event => {
      clearTimeout(leaveTimer);
      const next = pointFocus(plot.data || [], event.points?.[0]);
      pinned = key(next) === key(pinned) ? null : next;
      hovering = null;
      activate();
      schedule();
    });
    plot.on("plotly_legendclick", event => {
      const scope = plot.data[event.curveNumber]?.meta?.scope;
      if (scope) {const next = {kind: "scope", value: scope}; pinned = key(pinned) === key(next) ? null : next; hovering = null; activate(); schedule();}
      return false;
    });
    plot.on("plotly_legenddoubleclick", () => false);
    plot.on("plotly_afterplot", refresh);
    plot.on("plotly_relayout", reposition);
    select.addEventListener("change", () => {pinned = options.get(select.value) || null; hovering = null; activate(); schedule();});
    const dismiss = () => {clearTimeout(leaveTimer); pinned = hovering = null; schedule();};
    clear.addEventListener("click", dismiss);
    close.addEventListener("click", dismiss);
    popup.addEventListener("mouseenter", () => clearTimeout(leaveTimer));
    popup.addEventListener("mouseleave", () => {hovering = null; schedule();});
    popup.addEventListener("keydown", event => {if (event.key === "Escape") {dismiss(); plot.focus({preventScroll: true});}});
    plot.addEventListener("keydown", event => {if (event.key === "Escape") {pinned = hovering = null; schedule();}});
    window.addEventListener("scroll", reposition, {capture: true, passive: true});
    window.addEventListener("resize", reposition);
    mounted.set(plot, true);
    controllers.set(id, dismiss);
    refresh();
  }

  function bindAll() {
    for (const id of chartIds) {
      const plot = document.querySelector(`#${id} .js-plotly-plot`);
      if (plot && typeof plot.on === "function" && !mounted.has(plot)) mount(plot, id);
    }
  }
  window.h1bChartFocus = {focusPlan, pointFocus, placePopup};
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
