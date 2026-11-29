/* Sharp vector streets; online rendering is independent of local city data. */
(function () {
  "use strict";
  const emptyStyle = {version: 8, sources: {}, layers: []};

  function mount(host, onChange) {
    const styleUrl = host.dataset.styleUrl;
    let enabled = new URLSearchParams(window.location.search).get("basemap") !== "offline";
    let hadError = false;
    let loaded = false;
    const label = document.createElement("label");
    label.className = "street-detail-toggle";
    const toggle = document.createElement("input");
    toggle.type = "checkbox";
    toggle.id = "map-street-detail";
    toggle.checked = enabled;
    const title = document.createElement("span");
    title.textContent = "Vector streets (online)";
    label.append(toggle, title);
    const status = document.createElement("span");
    status.id = "map-basemap-status";
    status.setAttribute("role", "status");
    host.replaceChildren(label, status);

    function showStatus() {
      const text = !enabled ? "Offline state map" : hadError
        ? "Some street detail could not load. Toggle to retry; local columns remain available."
        : loaded ? "Vector roads and labels · sharp at every zoom"
        : "Loading vector streets…";
      if (status.textContent !== text) status.textContent = text;
      status.dataset.state = !enabled ? "offline" : hadError ? "partial" : loaded ? "ready" : "loading";
    }
    toggle.addEventListener("change", () => {
      enabled = toggle.checked;
      loaded = false;
      hadError = false;
      showStatus();
      onChange();
    });
    showStatus();

    return {
      style() { return enabled ? styleUrl : emptyStyle; },
      needsFallback() { return !enabled || !loaded; },
      bind(map) {
        map.on("style.load", () => {
          // Keep street labels facing the screen instead of flattening them at 55° tilt.
          for (const layer of map.getStyle().layers || []) {
            if (layer.type !== "symbol" || !layer.layout?.["text-field"]) continue;
            map.setLayoutProperty(layer.id, "text-pitch-alignment", "viewport");
            map.setPaintProperty(layer.id, "text-halo-color", "#ffffff");
            map.setPaintProperty(layer.id, "text-halo-width", 1.25);
          }
        });
        map.on("idle", () => {
          if (!enabled || loaded || !map.isStyleLoaded()) return;
          loaded = true;
          showStatus();
          onChange();
        });
        // Registering a handler also suppresses the engine's default console error.
        map.on("error", () => { hadError = true; showStatus(); });
      }
    };
  }

  function metersPerPixel(view) {
    const zoom = Math.max(1, Math.min(18, view.zoom));
    const latitude = Math.max(-80, Math.min(80, view.latitude));
    return 40075016.686 * Math.cos(latitude * Math.PI / 180) / (512 * 2 ** zoom);
  }

  // One shared linear count scale, independent of filters and the focused city.
  // At street zoom the largest baseline column occupies ~150 map pixels before tilt.
  function geometry(view, baseElevationScale) {
    const mpp = metersPerPixel(view);
    const detail = Math.max(0, Math.min(1, (view.zoom - 7) / 4));
    return {
      radius: Math.max(.05, Math.min(26000, mpp * (3.5 + 4 * detail))),
      elevationScale: baseElevationScale * Math.min(1, mpp * (180 - 30 * detail) / 1000000),
      markerRadius: Math.max(.05, mpp * 2.5),
      selectionRadius: Math.max(.05, mpp * 12)
    };
  }

  window.h1bBasemap = {mount, geometry, metersPerPixel};
})();
