/* Switch views locally. Dash owns the data and keeps the inactive graphs mounted. */
(function () {
  "use strict";
  function fitCharts(section) {
    requestAnimationFrame(() => {
      for (const graph of section.querySelectorAll(".js-plotly-plot")) {
        // A graph first drawn in a hidden panel has Plotly's fallback dimensions.
        // Fit before the next paint instead of waiting for a debounced window resize.
        if (graph.clientWidth && graph.layout && window.Plotly) {
          window.Plotly.relayout(graph, {autosize: true});
        }
      }
    });
  }

  function show(tab) {
    const group = tab.closest('[role="tablist"]');
    for (const item of group.querySelectorAll('[role="tab"]')) {
      const selected = item === tab;
      const view = document.getElementById(item.getAttribute("aria-controls"));
      if (selected === !view.hidden) continue;
      if (!selected) {
        for (const clear of view.querySelectorAll(".plot-detail-tools button:enabled")) clear.click();
      }
      item.setAttribute("aria-selected", String(selected));
      item.tabIndex = selected ? 0 : -1;
      view.hidden = !selected;
      if (selected) fitCharts(view);
    }
  }

  document.addEventListener("click", event => {
    const tab = event.target.closest('.analysis-tabs [role="tab"]');
    if (tab) show(tab);
    if (event.target.closest("#reset")) {
      const first = document.querySelector('.analysis-tabs [role="tab"]');
      if (first) show(first);
      const more = document.getElementById("advanced-analysis");
      if (more) more.open = false;
    }
  });

  document.addEventListener("keydown", event => {
    const tab = event.target.closest('.analysis-tabs [role="tab"]');
    if (!tab || event.altKey || event.metaKey || event.ctrlKey) return;
    const tabs = [...tab.parentElement.querySelectorAll('[role="tab"]')];
    const i = tabs.indexOf(tab);
    const next = {ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i + tabs.length - 1) % tabs.length,
      Home: 0, End: tabs.length - 1}[event.key];
    if (next === undefined) return;
    event.preventDefault();
    show(tabs[next]);
    tabs[next].focus();
  });

  document.addEventListener("toggle", event => {
    if (event.target.id === "advanced-analysis" && event.target.open) fitCharts(event.target);
  }, true);
})();
