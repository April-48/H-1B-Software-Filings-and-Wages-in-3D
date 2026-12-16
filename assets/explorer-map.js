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
  let wheelZoom = false;
  let mapMode = "2d";
  let previousSelection = [];
  let lastCommand = null;
  // A comparison can stay active while the user browses another state.
  let browsingStates = true;
  let stateMode = false;
  let collapsed = false;
  let resizeObserver = null;
  let previousWidth = 0;
  let previousHeight = 0;
  let sequence = 0;
  let currentCities = [];
  let currentComparison = {rows: []};
  let hoverCityId = null;
  let hoverInfo = null;
  let calloutPreview = null;
  let mapTooltip = null;
  let cityLabels = null;
  let cityPicker = null;
  // Map navigation is local. Only an individual city changes the Dash comparison.
  const drillPath = [];
  let showOtherCities = false;
  const usd = new Intl.NumberFormat("en-US", {style: "currency", currency: "USD", maximumFractionDigits: 0});
  const integer = new Intl.NumberFormat("en-US");
  const heightReferenceMeters = 1000000;
  const cityZoom = 4.8;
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

  function proportionalRadius(city, maxCases) {
    return 18 * Math.sqrt(Math.max(0, city.cases) / Math.max(1, maxCases));
  }

  function mappingNotice(comparison) {
    return (comparison.rows || []).flatMap((city, index) => {
      const missing = city.unmapped_cases ?? (city.mapped ? 0 : city.cases);
      if (!city.cases || !missing) return [];
      const label = `${String.fromCharCode(65 + index)} · ${city.label}`;
      return [city.mapped ? `${label}: ${integer.format(city.mapped_cases)} of ${integer.format(city.cases)} cases mapped; ${integer.format(missing)} remain in the charts without coordinates.`
        : `${label} has no verified map location; its ${integer.format(city.cases)} cases remain in the comparison charts.`];
    }).join(" ");
  }

  function selectionView(container, deck) {
    const cities = (currentComparison.rows || []).map(row => currentCities.find(city => city.city_id === row.city_id)).filter(Boolean);
    if (cities.length < 2) return null;
    const origin = cities[0].longitude;
    const longitudes = cities.map(city => origin + ((city.longitude - origin + 540) % 360) - 180);
    const latitudes = cities.map(city => city.latitude);
    const bounds = [[Math.min(...longitudes), Math.min(...latitudes)], [Math.max(...longitudes), Math.max(...latitudes)]];
    const padding = Math.min(86, Math.floor(Math.min(container.clientWidth, container.clientHeight) * .3));
    const fitted = new deck.WebMercatorViewport({width: container.clientWidth, height: container.clientHeight})
      .fitBounds(bounds, {padding, maxZoom: 12, minExtent: .001});
    return {...currentView, longitude: fitted.longitude, latitude: fitted.latitude,
      zoom: Math.max(1, fitted.zoom), pitch: mapMode === "3d" ? 45 : 0, bearing: 0};
  }

  function zoomToMembers(members) {
    if (!members.length || !window.deck) return;
    const container = document.getElementById("city-map");
    const longitudes = members.map(city => city.longitude);
    const latitudes = members.map(city => city.latitude);
    const bounds = [[Math.min(...longitudes), Math.min(...latitudes)], [Math.max(...longitudes), Math.max(...latitudes)]];
    const fitted = new window.deck.WebMercatorViewport({width: container.clientWidth, height: container.clientHeight})
      .fitBounds(bounds, {padding: Math.min(90, .3 * Math.min(container.clientWidth, container.clientHeight)),
        maxZoom: 16, minExtent: .001});
    setView({longitude: fitted.longitude, latitude: fitted.latitude,
      zoom: Math.min(18, Math.max(cityZoom, currentView.zoom + 1, fitted.zoom)), pitch: 0, bearing: 0});
  }

  function clearDrill() {
    drillPath.length = 0;
    cityPicker?.hide();
  }

  function openArea(area) {
    cancelPendingPicks();
    const {members} = area;
    if (!members?.length) return;
    const parent = drillPath.at(-1);
    const state = area.overview ? area.state : null;
    // Coincident coordinates cannot be separated by zoom. Keep the list usable
    // without creating duplicate levels every time the same badge is clicked.
    if (!parent || parent.state !== state || parent.ids.size !== members.length ||
        !members.every(city => parent.ids.has(city.city_id))) {
      drillPath.push({state, ids: new Set(members.map(city => city.city_id)), from: {...currentView}});
    }
    cityPicker?.open(members, {state});
    zoomToMembers(members);
  }

  function backOneLevel() {
    const level = drillPath.pop();
    if (!level) return;
    cancelPendingPicks();
    const parent = drillPath.at(-1);
    if (parent) {
      cityPicker?.open(currentCities.filter(city => parent.ids.has(city.city_id)), {state: parent.state});
    } else cityPicker?.hide();
    setView(level.from);
  }

  function selectFromMap(cityId) {
    // Keep other cities available while building a comparison on the map.
    showOtherCities = true;
    window.dash_clientside.set_props("map-click", {data: {city_id: cityId, event_id: Date.now()}});
  }

  function locateCity(cityId) {
    const city = currentCities.find(row => row.city_id === cityId);
    if (!city || !instance) return;
    clearDrill();
    browsingStates = false;
    setView({longitude: city.longitude, latitude: city.latitude, zoom: 10});
  }

  function clearHover(repaint = true) {
    const hovered = hoverCityId;
    calloutPreview = null;
    hoverCityId = null;
    hoverInfo = null;
    if (mapTooltip) mapTooltip.hide();
    if (hovered && repaint && instance && buildLayers) instance.setProps({layers: buildLayers()});
  }

  function showCallout({label, trigger}) {
    // Keep both the name and its geographic anchor visible beside the card.
    const {x, y, width, height, anchorX, anchorY, radius} = label.point;
    mapTooltip?.show(label.city, {left: Math.min(x, anchorX - radius), top: Math.min(y, anchorY - radius),
      right: Math.max(x + width, anchorX + radius), bottom: Math.max(y + height, anchorY + radius)}, trigger, label.neighbors);
  }

  function previewCityLabel(label, visible, trigger = label.button) {
    if (!visible) {
      if (calloutPreview?.label === label && calloutPreview.trigger === trigger) clearHover();
      return;
    }
    if (hoverInfo) clearHover();
    calloutPreview = {label, trigger};
    showCallout(calloutPreview);
  }

  function comparisonCSV(comparison) {
    const metadata = comparison.metadata || {};
    const csvCell = value => {
      let text = String(value ?? "");
      if (/^[=+@\-\t\r]/.test(text)) text = "'" + text;
      return '"' + text.replace(/"/g, '""') + '"';
    };
    const table = [["City", "Cases", "Median annual wage lower bound (USD)", "Map coverage",
      "Dataset", "Period start", "Period end", "Employer filter", "Minimum annual pay (USD)",
      "Maximum annual pay (USD)", "Cohort", "Wage definition", "Sources", "Snapshot SHA-256",
      "Employer unit", "N/A wage-level cases", "Paired range cases", "Paired lower median (USD)",
      "Paired midpoint median (USD)", "Paired upper median (USD)", "Mapped cases", "Unmapped cases",
      "Distinct legal names", "Largest employer cases", "City top 10 cases", "City top 10 share"],
      ...(comparison.rows || []).map(row => [row.label, row.cases, row.median_wage,
        !row.cases ? "No cases" : row.unmapped_cases && row.mapped ? `Partial (${row.mapped_cases}/${row.cases})` : row.mapped ? "Mapped" : "Unlocated", metadata.dataset_id,
        metadata.period_start, metadata.period_end, metadata.employer || "All employers",
        metadata.wage_min, metadata.wage_max, metadata.cohort, metadata.wage_definition,
        metadata.source_url, metadata.snapshot_sha256, "Disclosed legal entity; parents not merged",
        row.na_cases, row.paired_cases, row.paired_lower, row.paired_midpoint, row.paired_upper, row.mapped_cases, row.unmapped_cases,
        row.employer_count, row.largest_employer, row.top_ten, row.top_ten_share])];
    return "\uFEFF" + table.map(row => row.map(csvCell).join(",")).join("\r\n");
  }

  function renderInspector() {
    const host = document.getElementById("map-inspector");
    if (!host) return;
    const comparisonRows = currentComparison.rows || [];
    host.dataset.comparing = String(Boolean(comparisonRows.length));
    host.dataset.cityCount = String(comparisonRows.length);
    const rows = currentCities.filter(city => city.selected);
    const header = document.createElement("div");
    header.className = "map-inspector-heading";
    const title = document.createElement("button");
    title.type = "button";
    title.id = "toggle-counts";
    function syncPanel() {
      host.dataset.collapsed = String(collapsed);
      title.textContent = collapsed ? "Show counts ▸" : "City counts ▾";
      title.setAttribute("aria-expanded", String(!collapsed));
    }
    title.addEventListener("click", () => {collapsed = !collapsed; syncPanel();});
    syncPanel();
    const clear = document.createElement("button");
    clear.type = "button";
    clear.textContent = "Clear cities";
    clear.id = "map-clear-cities";
    clear.disabled = !comparisonRows.length;
    clear.addEventListener("click", () => window.dash_clientside.set_props("map-click", {data: {clear: true, event_id: Date.now()}}));
    const actions = document.createElement("div");
    actions.className = "map-inspector-actions";
    if (comparisonRows.length) {
      const download = document.createElement("a");
      download.textContent = "CSV";
      download.download = "h1b-city-comparison.csv";
      download.setAttribute("aria-label", "Download selected city counts and median pay as CSV");
      download.href = "data:text/csv;charset=utf-8," + encodeURIComponent(comparisonCSV(currentComparison));
      actions.append(download);
    }
    actions.append(clear);
    header.append(title, actions);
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
        name.textContent = `${String.fromCharCode(65 + index)} · ${city.label}` + (city.cases && !city.mapped ? " · unlocated" : "");
        name.style.color = city.color;
        const count = document.createElement("span");
        count.textContent = `${integer.format(city.cases)} cases${city.small_sample ? " · n<10" : ""}`;
        label.append(name, count);
        const track = document.createElement("div");
        track.className = "city-count-track";
        track.setAttribute("aria-hidden", "true");
        const fill = document.createElement("div");
        fill.className = "city-count-fill" + (index > 0 ? " city-count-pattern" : "");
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
      const duplicates = rows.some((city, index) => rows.slice(index + 1).some(other => city.latitude === other.latitude && city.longitude === other.longitude));
      note.textContent = "Shared zero baseline · current employer/pay filters" + (duplicates ? " · Some cities share a representative point; use these labeled rows to distinguish them." : "");
      host.replaceChildren(header, chart, axis, summary, note);
    } else host.replaceChildren();
  }

  function widthForZoom(width) {
    return Math.max(width - (width < 500 ? 80 : 0), 200);
  }

  function defaultView(camera, container) {
    const preset = cameras[camera] || cameras.us;
    const zoom = preset.zoom + Math.log2(widthForZoom(container.clientWidth) / 900);
    return {...preset, bearing: mapMode === "2d" ? 0 : preset.bearing, pitch: mapMode === "2d" ? 0 : preset.pitch,
      zoom: camera === "us" || camera === "flat" ? Math.min(cityZoom - .1, zoom) : zoom,
      minZoom: 1, maxZoom: 18, minPitch: 0, maxPitch: 80};
  }

  function exploringStates() {
    return browsingStates && mapMode === "2d";
  }

  function nationalView(container) {
    browsingStates = true;
    showOtherCities = false;
    mapMode = "2d";
    dragMode = "pan";
    clearDrill();
    return defaultView("us", container);
  }

  function controllerOptions() {
    return {dragMode, dragPan: true, dragRotate: mapMode === "3d", touchRotate: mapMode === "3d",
      keyboard: true, inertia: 100, doubleClickZoom: true, scrollZoom: wheelZoom};
  }

  function setView(next) {
    clearHover(false);
    currentView = {...currentView, ...next};
    if (mapMode === "2d") {currentView.pitch = 0; currentView.bearing = 0;}
    currentView.pitch = Math.max(0, Math.min(80, currentView.pitch));
    currentView.zoom = Math.max(1, Math.min(18, currentView.zoom));
    if (drillPath.length && (mapMode !== "2d" || (exploringStates() && currentView.zoom < cityZoom))) clearDrill();
    if (instance) instance.setProps({viewState: currentView, layers: buildLayers(), controller: controllerOptions()});
    if (cameraControls) cameraControls.setState(currentView, dragMode);
    if (surfaceControls) surfaceControls.setState(currentView, dragMode);
    if (basemap?.setView) basemap.setView(currentView);
  }

  function mountNavigation(container) {
    const host = document.getElementById("map-navigation");
    if (cameraControls || !host) return;
    const handlers = {
      onMode(mode) {
        dragMode = mode;
        if (mode === "rotate" && mapMode !== "3d") {mapMode = "3d"; setView({pitch: 55});}
        if (instance) instance.setProps({controller: controllerOptions()});
        cameraControls.setState(currentView, dragMode);
        if (surfaceControls) surfaceControls.setState(currentView, dragMode);
      },
      onZoom(change) { setView({zoom: currentView.zoom + change}); },
      onAngle(key, value) { if (key === "pitch" && value > 0) mapMode = "3d"; setView({[key]: value}); },
      onTilt() { mapMode = "3d"; setView({pitch: 55}); },
      onTopDown() { mapMode = "2d"; dragMode = "pan"; setView({pitch: 0, bearing: 0}); },
      mapMode() { return mapMode; },
      mappingNotice() {return mappingNotice(currentComparison);},
      onChooseCities() {clearHover(false); if (cityPicker) cityPicker.open(currentCities, {all: true});},
      stateMode() {return stateMode;},
      exploringStates,
      canGoBack() {return drillPath.length > 0;},
      onBack: backOneLevel,
      onNational() {
        cancelPendingPicks();
        setView(nationalView(container));
      },
      onFitCities() {
        browsingStates = false;
        clearDrill();
        const fitted = selectionView(container, window.deck);
        if (fitted) setView(fitted);
        else {
          const located = currentComparison.rows.find(row => currentCities.some(c => c.city_id === row.city_id));
          if (located) locateCity(located.city_id);
        }
      },
      canFit() {return currentComparison.rows.some(row => currentCities.some(city => city.city_id === row.city_id));},
      onOtherCities(enabled) {
        showOtherCities = enabled;
        setView({});
      },
      otherCities() { return showOtherCities; },
      selectionCount() { return currentComparison.rows.length; },
      hasMapped() {return currentComparison.rows.some(row => row.mapped);},
      onWheelZoom(enabled) {
        wheelZoom = enabled;
        if (instance) instance.setProps({controller: controllerOptions()});
      },
      wheelZoom() { return wheelZoom; },
      onReset() {
        clearDrill();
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
    message.textContent = "Map unavailable. Use the city list or scatterplot to compare cities.";
  }

  async function update(payload, camera, height, opacity, reset, catalog = null, command = null) {
    if (!payload) return "";
    const request = ++sequence;
    const container = document.getElementById("city-map");
    if (!container) return "";
    try {
      const data = payload.cities || [];
      const selected = data.filter(city => city.selected);
      currentCities = data;
      currentComparison = payload.comparison || {rows: []};
      if (!cityPicker && window.h1bMapPicker) cityPicker = window.h1bMapPicker.mount(document.getElementById("city-browser-host"), {
        onToggle: cityId => window.dash_clientside.set_props("map-click", {data: {city_id: cityId, event_id: Date.now()}}),
        onLocate: locateCity,
        onShowAll() {drillPath.length = 0; if (instance) setView({});},
        onZoom: members => zoomToMembers(currentCities.filter(city => members.some(member => member.city_id === city.city_id)))
      });
      const selectedIds = currentComparison.rows.map(row => row.city_id);
      const selectionKey = selectedIds.join(";");
      const selectionChanged = previousSelection.join(";") !== selectionKey;
      const resetView = previousDataset !== payload.dataset_id || previousReset !== reset || previousCamera !== camera;
      if (resetView || (drillPath.length && selectionChanged)) clearDrill();
      if (drillPath.length) {
        const available = new Set(data.map(city => city.city_id));
        if (drillPath.some(level => [...level.ids].some(id => !available.has(id)))) clearDrill();
      }
      cityPicker?.setState(catalog || data, selectedIds, currentComparison.rows);
      const [deck, maplibre, geography] = await loadResources();
      if (request !== sequence) return "";
      const overview = window.h1bOverview;
      const states = overview ? overview.stateMarks(payload.states || [], data) : [];
      const previewId = calloutPreview?.label.city.city_id ?? hoverCityId;
      if (selectionChanged || !data.some(city => city.city_id === previewId)) clearHover(false);
      const mappedPair = selectedIds.map(id => data.find(city => city.city_id === id)).filter(Boolean);
      const applyCommand = command && command.event !== lastCommand && command.cities.join(";") === selectionKey;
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
            info.viewport.project([city.longitude, city.latitude, mapMode === "3d" ? city.cases * geometry.elevationScale : 0]));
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
        // One common viewport factor reduces mobile overlap without changing area ratios.
        const circleScale = Math.max(.45, Math.min(1, container.clientWidth / 900));
        const browsing = exploringStates() && states.length > 0;
        stateMode = browsing && currentView.zoom < cityZoom;
        const viewport = new deck.WebMercatorViewport({...currentView, width: container.clientWidth, height: container.clientHeight});
        // A child group may only contain members of the clicked parent. Nearby
        // cities outside that group must not get merged into its subtotals.
        const area = drillPath.at(-1);
        const groupIds = area && !area.state ? area.ids : null;
        // While exploring, include selected members in their original groups so
        // the subtotal stays stable and selection rings cannot cover a badge.
        const background = stateMode || (!browsing && selected.length && !showOtherCities) ? []
          : data.filter(city => (browsing || !city.selected) && (!groupIds || groupIds.has(city.city_id)));
        // A drilled group has its own labelled scale. Use all its members, even
        // while panning, so the same city's area never jumps at the screen edge.
        const groupCounts = groupIds ? [...new Set(background.map(city => city.cases))].sort((a, b) => a - b) : [];
        const local = groupCounts.length > 0;
        const maximum = local ? groupCounts.at(-1) : stateMode ? payload.max_state_cases : payload.max_cases;
        const factor = local ? 1 : stateMode ? 1.65 * Math.max(.56, circleScale) : circleScale;
        const radius = city => factor * proportionalRadius(city, maximum);
        const grouping = window.h1bMapLayout && mapMode === "2d" && !stateMode
          ? window.h1bMapLayout.groupCities(background, viewport.project?.bind(viewport), viewport.unproject?.bind(viewport),
            radius, container.clientWidth, container.clientHeight, currentView.zoom)
          : {cities: background, groups: []};
        const marked = browsing ? grouping.cities.filter(city => city.selected) : groupIds ? [] : selected;
        const visible = stateMode ? states : browsing ? grouping.cities : [...grouping.cities, ...marked];
        const groups = grouping.groups;
        const cityView = !stateMode && mapMode === "2d";
        const tiny = cityView ? visible.filter(city => !city.selected && radius(city) < 3.5) : [];
        overview?.legend(stateMode ? "state" : mapMode, radius, maximum, groupCounts, tiny.length > 0);
        const focusCities = browsing ? [] : marked;
        const active = new Set(hoverCityId ? [hoverCityId] : focusCities.map(city => city.city_id));
        const key = [...active].join(";");
        const color = city => cityColor(city, active, payload.context_color);
        // Keep city annotations independent of the state count and wage layers.
        // Clicking through the SVG pins must still select the underlying state.
        let callouts = [];
        if (cityLabels && viewport.project) {
          const members = groupIds ? mappedPair.filter(city => browsing && groupIds.has(city.city_id)) : mappedPair;
          const points = members.map(city => {
            const group = browsing && groups.find(mark => mark.members.includes(city));
            const anchor = group || city;
            const [x, y] = viewport.project([anchor.longitude, anchor.latitude]);
            const size = stateMode ? 7 : mapMode === "2d" ? radius(city) + 3 : 9;
            return {city, x, y, anchorX: x, anchorY: y, radius: group ? group.radius : size};
          });
          const obstacles = browsing && points.length ? [...visible, ...groups].map(mark => {
            const [x, y] = viewport.project([mark.longitude, mark.latitude]);
            const r = (mark.cluster ? mark.radius : radius(mark)) + 4;
            return {x: x - r, y: y - r, width: 2 * r, height: 2 * r};
          }) : [];
          callouts = cityLabels.render(points, container.clientWidth, container.clientHeight,
            {compact: browsing, pins: stateMode, obstacles});
        }
        const labels = stateMode && viewport.project ? overview.labels(states, viewport, radius,
          container.clientWidth, container.clientHeight, callouts) : [];
        // Thin screen-facing rings keep the true city location visible.
        const selectionRing = {data: marked, getPosition: d => [d.longitude, d.latitude],
          filled: false, stroked: true, billboard: true, radiusUnits: "pixels",
          getRadius: city => mapMode === "2d" ? Math.max(5, radius(city) + 3) : 9,
          updateTriggers: {getRadius: [mapMode, factor, maximum]},
          lineWidthUnits: "pixels", pickable: true,
          parameters: {depthCompare: "always", depthWriteEnabled: false}};
        return [
          basemap.needsFallback() && new deck.GeoJsonLayer({id: "states", data: geography, pickable: false,
            filled: true, stroked: true, getFillColor: [231, 237, 231],
            getLineColor: [176, 193, 184], lineWidthMinPixels: .7}),
          // Enlarge the hit area independently of the quantitative circle.
          // Visible marks and group badges above it get first priority.
          cityView && new deck.ScatterplotLayer({id: "city-hit-targets", data: visible, pickable: true,
            getPosition: d => [d.longitude, d.latitude], radiusUnits: "pixels",
            getRadius: 12, getFillColor: [0, 0, 0, 0]}),
          tiny.length > 0 && new deck.ScatterplotLayer({id: "city-locators", data: tiny, pickable: false,
            getPosition: d => [d.longitude, d.latitude], radiusUnits: "pixels", getRadius: 6,
            getFillColor: [255, 255, 255, 235], stroked: true, getLineColor: color,
            lineWidthUnits: "pixels", getLineWidth: 2, updateTriggers: {getLineColor: [key]}}),
          mapMode === "2d" && new deck.ScatterplotLayer({id: stateMode ? "state-count-circles" : "city-count-circles", data: visible, pickable: true,
            getPosition: d => [d.longitude, d.latitude], radiusUnits: "pixels",
            getRadius: radius,
            getFillColor: color, opacity: opacity || 1, stroked: true,
            getLineColor: [40, 45, 50, 200], lineWidthUnits: "pixels",
            getLineWidth: city => !active.size || active.has(city.city_id) ? .7 : 0,
            updateTriggers: {getFillColor: [key], getLineWidth: [key], getRadius: [maximum, factor]}}),
          stateMode && deck.TextLayer && new deck.TextLayer({id: "state-count-labels", data: labels, pickable: true,
            getPosition: d => [d.longitude,d.latitude], getText: d => d.text, getPixelOffset: d => d.offset,
            getColor: [22, 56, 46], getSize: 11, fontFamily: "Arial, sans-serif", fontWeight: 600,
            background: true, getBackgroundColor: [255,255,255,228], backgroundPadding: [3,2],
            getTextAnchor: "middle", getAlignmentBaseline: "center"}),

          mapMode === "2d" && new deck.ScatterplotLayer({id: "city-groups", data: groups, pickable: true,
            getPosition: d => [d.longitude, d.latitude], radiusUnits: "pixels", getRadius: d => d.radius,
            getFillColor: [234, 241, 238, 245], stroked: true, getLineColor: [112, 135, 125],
            lineWidthUnits: "pixels", getLineWidth: 1.2}),
          mapMode === "2d" && deck.TextLayer && new deck.TextLayer({id: "city-group-counts", data: groups, pickable: true,
            getPosition: d => [d.longitude, d.latitude], getText: d => d.cases >= 1000 ? (d.cases / 1000).toFixed(1) + "k" : String(d.cases),
            getColor: [44, 76, 63], getSize: 12, fontFamily: "Arial, sans-serif", fontWeight: 600,
            getTextAnchor: "middle", getAlignmentBaseline: "center", billboard: true}),
          mapMode === "3d" && new deck.ScatterplotLayer({id: "city-footprints", data: visible, pickable: true,
            getPosition: d => [d.longitude, d.latitude], getRadius: geometry.markerRadius,
            radiusMinPixels: 1.7, getFillColor: color, opacity: .65,
            updateTriggers: {getFillColor: [key]}}),
          mapMode === "3d" && new deck.ColumnLayer({id: "city-filings", data: visible, pickable: true,
            diskResolution: 24, radius: geometry.radius, extruded: true,
            opacity: opacity || 1, flatShading: true,
            getPosition: d => [d.longitude, d.latitude], getElevation: d => d.cases,
            elevationScale: geometry.elevationScale, getFillColor: color,
            updateTriggers: {getFillColor: [key]},
            material: {ambient: .9, diffuse: .3, shininess: 8}}),
          new deck.ScatterplotLayer({...selectionRing, id: "selected-city-halos",
            getLineColor: [255, 255, 255], getLineWidth: 5, lineWidthMinPixels: 5, lineWidthMaxPixels: 5}),
          new deck.ScatterplotLayer({...selectionRing, id: "selected-cities",
            getLineColor: d => d.comparison_color, getLineWidth: 2, lineWidthMinPixels: 2, lineWidthMaxPixels: 2})
        ].filter(Boolean);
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
          // A delayed canvas pick must not replace a focused label's city with a state.
          if (calloutPreview || cityPicker?.isOpen()) return;
          const {object} = info;
          const next = object && !object.cluster ? object.city_id : null;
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
          if (object?.overview || object?.cluster) {
            openArea(object);
            return;
          }
          if (object && object.city_id && window.dash_clientside) {
            const pick = {point: event.offsetCenter && {...event.offsetCenter}};
            const cityId = object.city_id;
            pick.timer = setTimeout(() => {
              pendingPicks.delete(pick);
              selectFromMap(cityId);
            }, doubleClickInterval);
            pendingPicks.add(pick);
          }
        },
        onError: error => showError(container, error),
        getCursor: ({isDragging, isHovering}) => isDragging ? "grabbing" : (isHovering ? "pointer" : "grab")
      };
      if (!instance || resetView) {
        clearHover(false);
        if (previousDataset !== payload.dataset_id || previousReset !== reset || camera === "flat") mapMode = "2d";
        currentView = defaultView(camera, container);
        if (previousDataset !== payload.dataset_id || previousReset !== reset) {
          dragMode = "pan";
          wheelZoom = false;
        }
        props.controller = controllerOptions();
      }
      if (!command) lastCommand = null;
      // Manual additions from any view return to the overview, including the
      // global search and list. Only an explicit preset requests a camera fit.
      const added = selectedIds.some(id => !previousSelection.includes(id));
      if (applyCommand) {
        lastCommand = command.event;
        browsingStates = false;
        mapMode = command.mode;
        showOtherCities = false;
        dragMode = "pan";
        collapsed = false;
        clearDrill();
      } else if (added || (previousSelection.length && !selectedIds.length)) {
        currentView = nationalView(container);
      }
      props.controller = controllerOptions();
      if (!cityLabels && window.h1bMapLayout) cityLabels = window.h1bMapLayout.mount(container, city => {
        if (exploringStates()) return locateCity(city.city_id);
        setView({longitude: city.longitude, latitude: city.latitude, zoom: Math.min(18, Math.max(11, currentView.zoom + 2))});
      }, previewCityLabel);
      const fitSelection = (applyCommand || selectionChanged) && !exploringStates();
      if (fitSelection && mappedPair.length >= 2) {
        clearHover(false);
        currentView = selectionView(container, deck) || currentView;
      }
      if (fitSelection && mappedPair.length === 1) {
        const city = mappedPair[0];
        currentView = {...currentView, longitude: city.longitude, latitude: city.latitude, zoom: 9};
      }
      previousSelection = selectedIds;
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
      if (calloutPreview) showCallout(calloutPreview);
      else if (hoverInfo && hoverCityId) {
        const city = (stateMode ? states : data).find(city => city.city_id === hoverCityId);
        if (city) showHover({...hoverInfo, object: city});
        else clearHover();
      }
      previousCamera = camera;
      previousDataset = payload.dataset_id;
      previousReset = reset;
      mountNavigation(container);
      cameraControls.setState(currentView, dragMode);
      surfaceControls.setState(currentView, dragMode);
      renderInspector();
      if (basemap.setView) basemap.setView(currentView);
      if (!resizeObserver) {
        previousWidth = container.clientWidth;
        previousHeight = container.clientHeight;
        resizeObserver = new ResizeObserver(() => {
          const width = container.clientWidth;
          const height = container.clientHeight;
          const fitted = !exploringStates() && (width !== previousWidth || height !== previousHeight) && width > 0 && height > 0
            ? selectionView(container, deck) : null;
          if (fitted) {
            setView(fitted);
          } else if (width > 0 && previousWidth > 0 && width !== previousWidth) {
            const zoom = currentView.zoom + Math.log2(widthForZoom(width) / widthForZoom(previousWidth));
            // A fullscreen resize must not drill into a state or leave its city list.
            setView({zoom: !exploringStates() ? zoom : stateMode ? Math.min(cityZoom - .1, zoom) : Math.max(cityZoom, zoom)});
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
  window.h1bMap = {update, cityColor, comparisonCSV, proportionalRadius, mappingNotice};
  window.addEventListener("beforeunload", () => {
    cancelPendingPicks();
    if (resizeObserver) resizeObserver.disconnect();
    if (surfaceControls) surfaceControls.destroy();
    if (mapTooltip) mapTooltip.destroy();
    if (cityLabels) cityLabels.destroy();
    if (cityPicker) cityPicker.destroy();
    if (instance) instance.finalize();
  });
})();
