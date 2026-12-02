/* Browser-only map adapter. No case-level records or filtering logic live here. */
(function () {
  "use strict";
  const assetBase = new URL(".", document.currentScript.src);
  const cameras = {
    us: {longitude: -97, latitude: 38, zoom: 3.35, pitch: 60, bearing: -15},
    flat: {longitude: -97, latitude: 38, zoom: 3.35, pitch: 0, bearing: 0},
    west: {longitude: -121, latitude: 39, zoom: 5, pitch: 60, bearing: 0},
    east: {longitude: -74, latitude: 40.7, zoom: 5.5, pitch: 60, bearing: -12},
    alaska: {longitude: -150, latitude: 64, zoom: 3.4, pitch: 55, bearing: 0},
    hawaii: {longitude: -157, latitude: 20.8, zoom: 6, pitch: 55, bearing: 0},
    territories: {longitude: -66.4, latitude: 18.2, zoom: 7, pitch: 55, bearing: 0}
  };
  let instance = null;
  let resources = null;
  let previousCamera = null;
  let previousDataset = null;
  let previousReset = null;
  let currentView = null;
  let cameraControls = null;
  let surfaceControls = null;
  let basemap = null;
  let buildLayers = null;
  let dragMode = "pan";
  let resizeObserver = null;
  let previousWidth = 0;
  let previousHeight = 0;
  let sequence = 0;
  let currentCities = [];
  let currentComparison = {rows: []};
  let focusedCityId = null;
  let hoverCityId = null;
  let hoverInfo = null;
  let mapTooltip = null;
  const usd = new Intl.NumberFormat("en-US", {style: "currency", currency: "USD", maximumFractionDigits: 0});
  const integer = new Intl.NumberFormat("en-US");
  const heightReferenceMeters = 1000000;
  const doubleClickInterval = 650;
  const doubleClickDistance = 16;
  const pendingPicks = new Set();

  function cancelPendingPicks(event) {
    for (const pick of pendingPicks) {
      const point = event?.offsetCenter;
      if (!point || !pick.point || Math.hypot(point.x - pick.point.x, point.y - pick.point.y) <= doubleClickDistance) {
        clearTimeout(pick.timer);
        pendingPicks.delete(pick);
      }
    }
  }

  function cityColor(city, active, contextColor) {
    return !active.size || active.has(city.city_id) ? [...city.color, 255] : [...contextColor];
  }

  function clearHover(repaint = true) {
    const hovered = hoverCityId;
    hoverCityId = null;
    hoverInfo = null;
    if (mapTooltip) mapTooltip.hide();
    if (hovered && repaint && instance && buildLayers) instance.setProps({layers: buildLayers()});
  }

  function renderInspector() {
    const host = document.getElementById("map-inspector");
    if (!host) return;
    const comparisonRows = currentComparison.rows || [];
    host.dataset.comparing = String(Boolean(comparisonRows.length));
    const rows = currentCities.filter(city => city.selected);
    const header = document.createElement("div");
    header.className = "map-inspector-heading";
    const title = document.createElement("strong");
    title.textContent = comparisonRows.length ? "2D city comparison" : "Nothing selected";
    const clear = document.createElement("button");
    clear.type = "button";
    clear.textContent = "Clear cities";
    clear.id = "map-clear-cities";
    clear.disabled = !focusedCityId && !currentCities.some(city => city.selected);
    clear.addEventListener("click", () => window.dash_clientside.set_props("map-click", {data: {clear: true, event_id: Date.now()}}));
    const actions = document.createElement("div");
    actions.className = "map-inspector-actions";
    if (comparisonRows.length) {
      const download = document.createElement("a");
      download.textContent = "CSV";
      download.download = "h1b-city-comparison.csv";
      download.setAttribute("aria-label", "Download selected city counts and median pay as CSV");
      const csvCell = value => {
        let text = String(value ?? "");
        if (/^[=+@\-\t\r]/.test(text)) text = "'" + text;
        return '"' + text.replace(/"/g, '""') + '"';
      };
      const table = [["City", "Cases", "Median annual wage lower bound (USD)", "Map coverage"],
        ...comparisonRows.map(row => [row.label, row.cases, row.median_wage, row.mapped ? "Mapped" : "Unlocated"])];
      download.href = "data:text/csv;charset=utf-8," + encodeURIComponent("\uFEFF" + table.map(row => row.map(csvCell).join(",")).join("\r\n"));
      actions.append(download);
    }
    actions.append(clear);
    header.append(title, actions);
    const body = document.createElement("div");
    body.className = "map-inspector-values";
    for (const city of rows) {
      const row = document.createElement("div");
      const name = document.createElement("strong");
      name.textContent = city.city_label;
      const values = document.createElement("span");
      values.textContent = `${integer.format(city.cases)} cases · ${usd.format(city.median_wage)} median pay · ${integer.format(city.employers)} employers${city.small_sample ? " · Small sample (n < 10)" : ""}`;
      row.append(name, values);
      body.appendChild(row);
    }
    if (!rows.length) body.textContent = focusedCityId
      ? "This city has no mapped cases under the current filters. Comparison charts retain any unlocated records."
      : "Choose City A, then City B in the search boxes above the map. Their exact counts appear here on a shared 2D baseline.";
    if (comparisonRows.length) {
      const chart = document.createElement("div");
      chart.className = "city-count-chart";
      chart.setAttribute("role", "group");
      chart.setAttribute("aria-label", "City filing counts on a shared zero baseline. Values remain unchanged when the map rotates.");
      for (const [index, city] of comparisonRows.entries()) {
        const row = document.createElement("div");
        row.className = "city-count-row";
        row.dataset.cityId = city.city_id;
        const label = document.createElement("div");
        label.className = "city-count-label";
        const name = document.createElement("strong");
        name.textContent = city.label + (city.cases && !city.mapped ? " · unlocated" : "");
        name.style.color = city.color;
        const count = document.createElement("span");
        count.textContent = `${integer.format(city.cases)} cases${city.small_sample ? " · n<10" : ""}`;
        label.append(name, count);
        const track = document.createElement("div");
        track.className = "city-count-track";
        track.setAttribute("aria-hidden", "true");
        const fill = document.createElement("div");
        fill.className = "city-count-fill" + (index === 1 ? " city-count-pattern" : "");
        fill.style.width = `${100 * city.cases / (currentComparison.axis_max || 1)}%`;
        fill.style.backgroundColor = city.color;
        track.append(fill);
        row.append(label, track);
        chart.append(row);
      }
      const axis = document.createElement("div");
      axis.className = "city-count-axis";
      const zero = document.createElement("span");
      zero.textContent = "0";
      const maximum = document.createElement("span");
      maximum.textContent = `${integer.format(currentComparison.axis_max)} cases`;
      axis.append(zero, maximum);
      const summary = document.createElement("p");
      summary.className = "city-count-summary";
      summary.textContent = currentComparison.summary;
      const note = document.createElement("p");
      note.className = "city-count-note";
      note.textContent = "Shared zero baseline · current employer/pay filters";
      host.replaceChildren(header, chart, axis, summary, note);
    } else host.replaceChildren(header, body);
  }

  function widthForZoom(width) {
    return Math.max(width - (width < 500 ? 80 : 0), 200);
  }

  function defaultView(camera, container) {
    const preset = cameras[camera] || cameras.us;
    return {...preset, zoom: preset.zoom + Math.log2(widthForZoom(container.clientWidth) / 900),
      minZoom: 1, maxZoom: 18, minPitch: 0, maxPitch: 80};
  }

  function controllerOptions() {
    return {dragMode, dragPan: true, dragRotate: true, touchRotate: true,
      keyboard: true, inertia: 100, doubleClickZoom: true};
  }

  function setView(next) {
    clearHover(false);
    currentView = {...currentView, ...next};
    currentView.pitch = Math.max(0, Math.min(80, currentView.pitch));
    currentView.zoom = Math.max(1, Math.min(18, currentView.zoom));
    if (instance) instance.setProps({viewState: currentView, layers: buildLayers()});
    if (cameraControls) cameraControls.setState(currentView, dragMode);
    if (surfaceControls) surfaceControls.setState(currentView, dragMode);
  }

  function mountNavigation(container) {
    const host = document.getElementById("map-navigation");
    if (cameraControls || !host) return;
    const handlers = {
      onMode(mode) {
        dragMode = mode;
        if (instance) instance.setProps({controller: controllerOptions()});
        cameraControls.setState(currentView, dragMode);
        if (surfaceControls) surfaceControls.setState(currentView, dragMode);
      },
      onZoom(change) { setView({zoom: currentView.zoom + change}); },
      onAngle(key, value) { setView({[key]: value}); },
      onTilt() { setView({pitch: 55}); },
      onReset() {
        dragMode = "pan";
        if (instance) instance.setProps({controller: controllerOptions()});
        setView(defaultView(previousCamera, container));
      }
    };
    cameraControls = window.h1bCameraControls.mount(host, handlers);
    surfaceControls = window.h1bMapSurface.mount(document.getElementById("map-stage"), handlers);
  }

  function loadResources() {
    if (!resources) {
      function scriptResource(globalName, filename) {
        return new Promise((resolve, reject) => {
          if (window[globalName]) return resolve(window[globalName]);
          const script = document.createElement("script");
          script.src = new URL(`vendor/${filename}`, assetBase).href;
          script.onload = () => window[globalName] ? resolve(window[globalName]) : reject(new Error("Map engine did not initialize."));
          script.onerror = () => reject(new Error("Local map engine could not be loaded."));
          document.head.appendChild(script);
        });
      }
      resources = Promise.all([
        scriptResource("deck", "deck.gl-9.1.14.min.js"),
        scriptResource("maplibregl", "maplibre-gl-4.7.1.min.js"),
        fetch(new URL("geo/us-states.json", assetBase)).then(response => {
          if (!response.ok) throw new Error("Local state geometry could not be loaded.");
          return response.json();
        })
      ]);
    }
    return resources;
  }

  function showError(container, error) {
    console.error("Map rendering failed:", error);
    let message = container.querySelector(".map-error");
    if (!message) {
      message = document.createElement("p");
      message.className = "map-error";
      message.setAttribute("role", "alert");
      container.appendChild(message);
    }
    message.textContent = "The 3D map needs WebGL2. You can still select cities above and use all comparison charts.";
  }

  async function update(payload, camera, height, opacity, reset, cityA, cityB, trigger = "") {
    if (!payload) return "";
    const request = ++sequence;
    const container = document.getElementById("city-map");
    if (!container) return "";
    try {
      const [deck, maplibre, geography] = await loadResources();
      if (request !== sequence) return "";
      const data = payload.cities || [];
      const selected = data.filter(city => city.selected);
      currentCities = data;
      currentComparison = payload.comparison || {rows: []};
      const previousFocus = focusedCityId;
      focusedCityId = cityB || cityA || null;
      if (previousFocus !== focusedCityId && hoverCityId !== focusedCityId) clearHover(false);
      if (!data.some(city => city.city_id === hoverCityId)) clearHover(false);
      window.dash_clientside.set_props("street-city-a", {disabled: !data.some(city => city.city_id === cityA)});
      window.dash_clientside.set_props("street-city-b", {disabled: !data.some(city => city.city_id === cityB)});
      const mappedPair = cityA && cityB ? [cityA, cityB].map(id => data.find(city => city.city_id === id)).filter(Boolean) : [];
      window.dash_clientside.set_props("view-city-pair", {disabled: mappedPair.length !== 2});
      const baseElevationScale = (heightReferenceMeters / Math.max(payload.max_cases, 1)) * (height || 1);
      if (!basemap) {
        basemap = window.h1bBasemap.mount(document.getElementById("map-basemap-controls"), () => {
          if (instance) instance.setProps({mapStyle: basemap.style(), layers: buildLayers()});
        });
      }
      const showHover = info => {
        if (!mapTooltip) return;
        const city = info.object;
        const geometry = window.h1bBasemap.geometry(currentView, baseElevationScale);
        const points = [];
        if (info.viewport?.project) {
          points.push(info.viewport.project([city.longitude, city.latitude, 0]),
            info.viewport.project([city.longitude, city.latitude, city.cases * geometry.elevationScale]));
        }
        if (Number.isFinite(info.x) && Number.isFinite(info.y)) points.push([info.x, info.y]);
        const visible = points.filter(point => point.every(Number.isFinite));
        if (!visible.length) return mapTooltip.hide();
        // Protect the complete projected column and its selection ring, rather
        // than just the mouse position halfway up a tall or tilted column.
        mapTooltip.show(city, {left: Math.min(...visible.map(point => point[0])) - 26,
          right: Math.max(...visible.map(point => point[0])) + 26,
          top: Math.min(...visible.map(point => point[1])) - 26,
          bottom: Math.max(...visible.map(point => point[1])) + 26});
      };
      buildLayers = () => {
        const geometry = window.h1bBasemap.geometry(currentView, baseElevationScale);
        const active = new Set(hoverCityId ? [hoverCityId] : selected.map(city => city.city_id));
        if (!hoverCityId && focusedCityId) active.add(focusedCityId);
        const key = [...active].join(";");
        const color = city => cityColor(city, active, payload.context_color);
        // Screen-facing rings keep a constant size at every zoom/tilt. Draw the
        // outline above neighboring columns so a selected city is never hidden.
        const selectionRing = {data: selected, getPosition: d => [d.longitude, d.latitude],
          filled: false, stroked: true, billboard: true, radiusUnits: "pixels", getRadius: 18,
          radiusMinPixels: 18, radiusMaxPixels: 18,
          lineWidthUnits: "pixels", pickable: true,
          parameters: {depthCompare: "always", depthWriteEnabled: false}};
        return [
          basemap.needsFallback() && new deck.GeoJsonLayer({id: "states", data: geography, pickable: false,
            filled: true, stroked: true, getFillColor: [226, 234, 242],
            getLineColor: [182, 196, 210], lineWidthMinPixels: .7}),
          new deck.ScatterplotLayer({id: "city-footprints", data, pickable: true,
            getPosition: d => [d.longitude, d.latitude], getRadius: geometry.markerRadius,
            radiusMinPixels: 1.7, getFillColor: color, opacity: .65,
            updateTriggers: {getFillColor: [key]}}),
          new deck.ColumnLayer({id: "city-filings", data, pickable: true,
            diskResolution: 24, radius: geometry.radius, extruded: true,
            opacity: opacity || 1, flatShading: true,
            getPosition: d => [d.longitude, d.latitude], getElevation: d => d.cases,
            elevationScale: geometry.elevationScale, getFillColor: color,
            updateTriggers: {getFillColor: [key]},
            material: {ambient: .9, diffuse: .3, shininess: 8}}),
          new deck.ScatterplotLayer({...selectionRing, id: "selected-city-outlines",
            getLineColor: [15, 23, 42], getLineWidth: 11, lineWidthMinPixels: 11, lineWidthMaxPixels: 11}),
          new deck.ScatterplotLayer({...selectionRing, id: "selected-city-halos",
            getLineColor: [255, 255, 255], getLineWidth: 8, lineWidthMinPixels: 8, lineWidthMaxPixels: 8}),
          new deck.ScatterplotLayer({...selectionRing, id: "selected-cities",
            getLineColor: d => d.comparison_color, getLineWidth: 5, lineWidthMinPixels: 5, lineWidthMaxPixels: 5})
        ];
      };
      const props = {
        controller: controllerOptions(),
        // Collect single taps immediately; commit a pick only after the shared
        // double-click window. The bundled engine also emits clicks before zoom.
        eventRecognizerOptions: {
          dblclick: {interval: doubleClickInterval, posThreshold: doubleClickDistance},
          click: {interval: 0}
        },
        onViewStateChange: ({viewState}) => setView(viewState),
        onInteractionStateChange: ({isDragging}) => { if (isDragging) clearHover(); },
        getTooltip: null,
        onHover: info => {
          const {object} = info;
          const next = object?.city_id || null;
          hoverInfo = object ? info : null;
          if (next !== hoverCityId) {
            hoverCityId = next;
            instance.setProps({layers: buildLayers()});
          }
          if (object) showHover(info);
          else if (mapTooltip) mapTooltip.hide();
        },
        onClick: ({object}, event) => {
          // deck.gl sends both recognized click and dblclick events here.
          // A zoom gesture must never toggle the city under the pointer.
          if (event.type === "dblclick") {
            cancelPendingPicks(event);
            return;
          }
          if (object && object.city_id && window.dash_clientside) {
            const pick = {point: event.offsetCenter && {...event.offsetCenter}};
            const cityId = object.city_id;
            pick.timer = setTimeout(() => {
              pendingPicks.delete(pick);
              window.dash_clientside.set_props("map-click", {data: {city_id: cityId, event_id: Date.now()}});
            }, doubleClickInterval);
            pendingPicks.add(pick);
          }
        },
        onError: error => showError(container, error),
        getCursor: ({isDragging, isHovering}) => isDragging ? "grabbing" : (isHovering ? "pointer" : "grab")
      };
      if (!instance || previousCamera !== camera || previousDataset !== payload.dataset_id || previousReset !== reset) {
        clearHover(false);
        currentView = defaultView(camera, container);
        if (previousDataset !== payload.dataset_id || previousReset !== reset) dragMode = "pan";
        props.controller = controllerOptions();
      }
      if (previousFocus && !focusedCityId && !selected.length) currentView = defaultView(camera, container);
      const streetTarget = trigger.includes("street-city-a.n_clicks") ? cityA
        : trigger.includes("street-city-b.n_clicks") ? cityB : null;
      const streetCity = data.find(city => city.city_id === streetTarget);
      if (streetCity) {
        clearHover(false);
        currentView = {...currentView, longitude: streetCity.longitude, latitude: streetCity.latitude,
          zoom: 14, pitch: 55, bearing: 0};
      }
      if (trigger.includes("view-city-pair.n_clicks") && mappedPair.length === 2) {
        clearHover(false);
        const [first, second] = mappedPair;
        // Unwrap the shorter arc for places on opposite sides of the date line.
        const secondLongitude = first.longitude + ((second.longitude - first.longitude + 540) % 360) - 180;
        const bounds = [[Math.min(first.longitude, secondLongitude), Math.min(first.latitude, second.latitude)],
          [Math.max(first.longitude, secondLongitude), Math.max(first.latitude, second.latitude)]];
        const fitted = new deck.WebMercatorViewport({width: container.clientWidth, height: container.clientHeight})
          .fitBounds(bounds, {padding: {top: 160, bottom: 60, left: 48, right: 48}, maxZoom: 10, minExtent: .01});
        currentView = {...currentView, longitude: fitted.longitude, latitude: fitted.latitude,
          zoom: Math.max(1, fitted.zoom), pitch: 45, bearing: 0};
      }
      props.viewState = currentView;
      props.layers = buildLayers();
      if (!instance) {
        const pixelRatio = Math.max(2, window.devicePixelRatio || 1);
        instance = new deck.DeckGL({...props, container, map: maplibre,
          mapStyle: basemap.style(), useDevicePixels: pixelRatio,
          mapOptions: {pixelRatio, antialias: true, maxPitch: 80, maxTileCacheSize: 96,
            fadeDuration: 0, attributionControl: {compact: false}},
          parameters: {clearColor: [0, 0, 0, 0]}});
        basemap.bind(instance.getMapboxMap());
      } else {
        instance.setProps(props);
      }
      if (!mapTooltip) mapTooltip = window.h1bMapTooltip.mount(document.getElementById("map-stage"), container, clearHover);
      if (hoverInfo && hoverCityId) {
        const city = data.find(city => city.city_id === hoverCityId);
        if (city) showHover({...hoverInfo, object: city});
      }
      previousCamera = camera;
      previousDataset = payload.dataset_id;
      previousReset = reset;
      mountNavigation(container);
      cameraControls.setState(currentView, dragMode);
      surfaceControls.setState(currentView, dragMode);
      renderInspector();
      if (!resizeObserver) {
        previousWidth = container.clientWidth;
        previousHeight = container.clientHeight;
        resizeObserver = new ResizeObserver(() => {
          const width = container.clientWidth;
          const height = container.clientHeight;
          if (width > 0 && previousWidth > 0 && width !== previousWidth) {
            setView({zoom: Math.max(1, Math.min(18, currentView.zoom + Math.log2(widthForZoom(width) / widthForZoom(previousWidth))))});
          } else if (height > 0 && height !== previousHeight) {
            setView({});
          }
          previousWidth = width;
          previousHeight = height;
        });
        resizeObserver.observe(container);
      }
      return `${data.length} cities`;
    } catch (error) {
      showError(container, error);
      return "Map unavailable";
    }
  }
  window.h1bMap = {update, cityColor};
  window.addEventListener("beforeunload", () => {
    cancelPendingPicks();
    if (resizeObserver) resizeObserver.disconnect();
    if (surfaceControls) surfaceControls.destroy();
    if (mapTooltip) mapTooltip.destroy();
    if (instance) instance.finalize();
  });
})();
