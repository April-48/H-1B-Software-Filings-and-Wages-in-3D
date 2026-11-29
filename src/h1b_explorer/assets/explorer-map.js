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
  let focusedCityId = null;
  let previousSelectedCity = null;
  const usd = new Intl.NumberFormat("en-US", {style: "currency", currency: "USD", maximumFractionDigits: 0});
  const integer = new Intl.NumberFormat("en-US");
  const heightReferenceMeters = 1000000;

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
      keyboard: true, inertia: 100, doubleClickZoom: false};
  }

  function setView(next) {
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
      onCityChange(cityId) { focusedCityId = cityId; },
      onFocus(cityId) {
        const city = currentCities.find(item => item.city_id === cityId);
        if (!city) return;
        focusedCityId = cityId;
        setView({longitude: city.longitude, latitude: city.latitude, zoom: 14,
          pitch: 55, bearing: 0});
      },
      onTilt() { setView({pitch: 55}); },
      onReset() {
        dragMode = "pan";
        if (instance) instance.setProps({controller: controllerOptions()});
        setView(defaultView(previousCamera, container));
      }
    };
    cameraControls = window.h1bCameraControls.mount(host, handlers, document.getElementById("map-city-shortcuts"));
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

  async function update(payload, camera, height, opacity, reset) {
    if (!payload) return "";
    const request = ++sequence;
    const container = document.getElementById("city-map");
    if (!container) return "";
    try {
      const [deck, maplibre, geography] = await loadResources();
      if (request !== sequence) return "";
      const data = payload.cities || [];
      const selected = data.filter(city => city.selected);
      const citiesChanged = currentCities !== data;
      currentCities = data;
      if (selected[0]?.city_id && selected[0].city_id !== previousSelectedCity) focusedCityId = selected[0].city_id;
      if (!data.some(city => city.city_id === focusedCityId)) focusedCityId = data[0]?.city_id || null;
      previousSelectedCity = selected[0]?.city_id;
      const baseElevationScale = (heightReferenceMeters / Math.max(payload.max_cases, 1)) * (height || 1);
      if (!basemap) {
        basemap = window.h1bBasemap.mount(document.getElementById("map-basemap-controls"), () => {
          if (instance) instance.setProps({mapStyle: basemap.style(), layers: buildLayers()});
        });
      }
      buildLayers = () => {
        const geometry = window.h1bBasemap.geometry(currentView, baseElevationScale);
        const viewport = new deck.WebMercatorViewport({...currentView,
          width: container.clientWidth, height: container.clientHeight});
        const visible = currentView.zoom < 8 ? data.slice(0, 2) : data.filter(city => {
          const [x, y] = viewport.project([city.longitude, city.latitude]);
          return x > 20 && x < viewport.width - 20 && y > 30 && y < viewport.height - 20;
        }).slice(0, 4);
        const focus = data.filter(city => city.city_id === focusedCityId);
        const labels = Array.from(new Map([...selected, ...focus, ...visible]
          .map(city => [city.city_id, city])).values());
        return [
          basemap.needsFallback() && new deck.GeoJsonLayer({id: "states", data: geography, pickable: false,
            filled: true, stroked: true, getFillColor: [226, 234, 242],
            getLineColor: [182, 196, 210], lineWidthMinPixels: .7}),
          new deck.ScatterplotLayer({id: "city-footprints", data, pickable: true,
            getPosition: d => [d.longitude, d.latitude], getRadius: geometry.markerRadius,
            radiusMinPixels: 1.7, getFillColor: d => d.color, opacity: .4}),
          new deck.ColumnLayer({id: "city-filings", data, pickable: true,
            diskResolution: 24, radius: geometry.radius, extruded: true,
            opacity: opacity || 1, flatShading: true,
            getPosition: d => [d.longitude, d.latitude], getElevation: d => d.cases,
            elevationScale: geometry.elevationScale, getFillColor: d => d.color,
            material: {ambient: .65, diffuse: .65, shininess: 8}}),
          new deck.ScatterplotLayer({id: "selected-cities", data: selected,
            getPosition: d => [d.longitude, d.latitude], filled: false, stroked: true,
            getRadius: geometry.selectionRadius, radiusMinPixels: 8, radiusMaxPixels: 24,
            getLineColor: d => d.selection_index === 0 ? [18,112,97] : [184,103,61],
            lineWidthMinPixels: 2.5, pickable: false}),
          new deck.TextLayer({id: "city-count-labels", data: labels, pickable: false,
            getPosition: d => [d.longitude, d.latitude, d.cases * geometry.elevationScale],
            getText: d => `${d.city_label}\n${integer.format(d.cases)} cases`,
            getSize: 14, fontFamily: "Arial", fontWeight: 600, outlineWidth: 2,
            outlineColor: [255, 255, 255, 255], fontSettings: {sdf: true},
            getColor: [24, 61, 51], getTextAnchor: "middle", getAlignmentBaseline: "bottom",
            getPixelOffset: [0, -8], billboard: true, background: true,
            backgroundPadding: [5, 3], getBackgroundColor: [255, 255, 255, 235],
            updateTriggers: {getPosition: [geometry.elevationScale]}})
        ];
      };
      const props = {
        controller: controllerOptions(),
        onViewStateChange: ({viewState}) => setView(viewState),
        getTooltip: ({object}) => object && object.city_id ? {
          text: `${object.city_label}\n${integer.format(object.cases)} unique LCA cases\n${usd.format(object.median_wage)} median annual pay\n${integer.format(object.employers)} employers${object.small_sample ? "\nSmall sample: n < 10" : ""}\nClick to toggle comparison`,
          style: {backgroundColor: "#183D33", color: "#FFFFFF", fontSize: "14px", lineHeight: "1.6", padding: "12px 15px", borderRadius: "10px", maxWidth: "300px"}
        } : null,
        onClick: ({object}) => {
          if (object && object.city_id && window.dash_clientside) {
            window.dash_clientside.set_props("map-click", {data: {city_id: object.city_id, event_id: Date.now()}});
          }
        },
        onError: error => showError(container, error),
        getCursor: ({isDragging, isHovering}) => isDragging ? "grabbing" : (isHovering ? "pointer" : "grab")
      };
      if (!instance || previousCamera !== camera || previousDataset !== payload.dataset_id || previousReset !== reset) {
        currentView = defaultView(camera, container);
        if (previousDataset !== payload.dataset_id || previousReset !== reset) dragMode = "pan";
        props.controller = controllerOptions();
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
      previousCamera = camera;
      previousDataset = payload.dataset_id;
      previousReset = reset;
      mountNavigation(container);
      if (citiesChanged) cameraControls.setCities(data, focusedCityId);
      cameraControls.setState(currentView, dragMode);
      surfaceControls.setState(currentView, dragMode);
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
  window.h1bMap = {update};
  window.addEventListener("beforeunload", () => {
    if (resizeObserver) resizeObserver.disconnect();
    if (surfaceControls) surfaceControls.destroy();
    if (instance) instance.finalize();
  });
})();
