/* Sharp vector streets; online rendering is independent of local city data. */
(function () {
  "use strict";
  const emptyStyle = {version: 8, sources: {}, layers: []};

  function mount(host, onChange) {
    const styleUrl = host.dataset.styleUrl;
    const requested = new URLSearchParams(window.location.search).get("basemap");
    let mode = requested === "offline" ? "offline" : requested === "streets" ? "streets" : "auto";
    let zoom = 3;
    let enabled = mode === "streets";
    let hadError = false;
    let loaded = false;
    const label = document.createElement("label");
    label.className = "street-detail-toggle";
    const toggle = document.createElement("select");
    toggle.id = "map-street-detail";
    toggle.setAttribute("aria-label", "Map street detail");
    for (const [value, text] of [["auto", "Auto · streets on zoom"], ["streets", "Always show streets"], ["offline", "Offline · state outlines"]]) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = text;
      toggle.append(option);
    }
    toggle.value = mode;
    const title = document.createElement("span");
    title.textContent = "Basemap detail";
    label.append(title, toggle);
    const status = document.createElement("span");
    status.id = "map-basemap-status";
    status.setAttribute("role", "status");
    host.replaceChildren(label, status);

    function showStatus() {
      const text = !enabled ? mode === "auto" ? "Overview · streets appear at zoom 6+" : "Offline state map" : hadError
        ? "Some street detail could not load. Toggle to retry; local data marks remain available."
        : loaded ? "Vector roads and labels · sharp at every zoom"
        : "Loading vector streets…";
      if (status.textContent !== text) status.textContent = text;
      status.dataset.state = !enabled ? "offline" : hadError ? "partial" : loaded ? "ready" : "loading";
      const toolbar = document.getElementById("map-detail-status");
      if (toolbar) {
        toolbar.textContent = !enabled ? mode === "auto" ? "Auto streets · zoom in" : "Offline map"
          : hadError ? "Street detail unavailable" : loaded ? "Street detail on" : "Loading street detail…";
        toolbar.dataset.state = status.dataset.state;
      }
    }
    function sync() {
      const next = mode === "streets" || (mode === "auto" && zoom >= 6);
      if (next === enabled) {showStatus(); return;}
      enabled = next;
      loaded = false;
      hadError = false;
      showStatus();
      onChange();
    }
    toggle.addEventListener("change", () => {
      mode = toggle.value;
      hadError = false;
      sync();
    });
    showStatus();

    return {
      setView(view) {zoom = view.zoom; sync();},
      style() { return enabled ? styleUrl : emptyStyle; },
      needsFallback() { return !enabled || !loaded; },
      bind(map) {
        map.on("style.load", () => {
          // Keep street labels facing the screen instead of flattening them at 55° tilt.
          for (const layer of map.getStyle().layers || []) {
            if (layer.type !== "symbol" || !layer.layout?.["text-field"]) continue;
            // Keep optional road labels; remove unrelated place/country labels.
            if (!/road|street|highway/i.test(layer.id)) {
              map.setLayoutProperty(layer.id, "visibility", "none");
              continue;
            }
            map.setLayoutProperty(layer.id, "text-pitch-alignment", "viewport");
            map.setPaintProperty(layer.id, "text-halo-color", "#ffffff");
            map.setPaintProperty(layer.id, "text-halo-width", 1.25);
          }
        });
        map.addControl?.(new window.maplibregl.ScaleControl({maxWidth: 120, unit: "imperial"}), "bottom-left");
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
      markerRadius: Math.max(.05, mpp * 2.5)
    };
  }

  window.h1bBasemap = {mount, geometry, metersPerPixel};
})();
