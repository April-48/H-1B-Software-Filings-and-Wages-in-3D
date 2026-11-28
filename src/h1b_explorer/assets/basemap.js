/* Viewport-only street tiles with an independent offline fallback and bounded cache. */
(function () {
  "use strict";

  function mount(host, onChange) {
    const tileUrl = host.dataset.tileUrl;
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
    title.textContent = "Street detail (online)";
    label.append(toggle, title);
    const status = document.createElement("span");
    status.id = "map-basemap-status";
    status.setAttribute("role", "status");
    host.replaceChildren(label, status);

    function showStatus() {
      const text = !enabled ? "Offline state map" : hadError
        ? "Some street tiles could not load; the offline map remains available."
        : loaded ? "Zoom in for city names, roads and streets."
        : "Loading street map…";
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
      layer(deck) {
        if (!enabled) return [];
        return [new deck.TileLayer({
          id: "street-basemap", data: tileUrl,
          minZoom: 0, maxZoom: 19, tileSize: 256,
          maxRequests: 4, maxCacheSize: 96, debounceTime: 150,
          refinementStrategy: "best-available", pickable: false,
          extent: [-180, -85.051129, 180, 85.051129],
          onTileLoad() { loaded = true; showStatus(); },
          onTileError() { hadError = true; showStatus(); },
          renderSubLayers(props) {
            if (!props.data) return null;
            const box = props.tile.boundingBox;
            const bounds = Array.isArray(box)
              ? [box[0][0], box[0][1], box[1][0], box[1][1]]
              : [props.tile.bbox.west, props.tile.bbox.south, props.tile.bbox.east, props.tile.bbox.north];
            return new deck.BitmapLayer(props, {
              data: null, image: props.data,
              bounds, pickable: false
            });
          }
        })];
      }
    };
  }

  // Display exaggeration follows camera zoom; every city retains the same case ratio.
  function geometry(view, referenceZoom, baseElevationScale) {
    const zoom = Math.max(1, Math.min(18, view.zoom));
    const latitude = Math.max(-80, Math.min(80, view.latitude));
    const metersPerPixel = 40075016.686 * Math.cos(latitude * Math.PI / 180) / (512 * 2 ** zoom);
    return {
      radius: Math.max(1, Math.min(26000, metersPerPixel * 3.5)),
      elevationScale: baseElevationScale * Math.min(1, 2 ** (referenceZoom - zoom)),
      markerRadius: Math.max(1, metersPerPixel * 2),
      selectionRadius: Math.max(1, metersPerPixel * 10)
    };
  }

  window.h1bBasemap = {mount, geometry};
})();
