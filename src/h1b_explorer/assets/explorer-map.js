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
  let basemap = null;
  let buildLayers = null;
  let dragMode = "rotate";
  let resizeObserver = null;
  let previousWidth = 0;
  let sequence = 0;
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
  }

  function mountNavigation(container) {
    const host = document.getElementById("map-navigation");
    if (cameraControls || !host) return;
    cameraControls = window.h1bCameraControls.mount(host, {
      onMode(mode) {
        dragMode = mode;
        if (instance) instance.setProps({controller: controllerOptions()});
        cameraControls.setState(currentView, dragMode);
      },
      onZoom(change) { setView({zoom: currentView.zoom + change}); },
      onAngle(key, value) { setView({[key]: value}); },
      onReset() {
        dragMode = "rotate";
        if (instance) instance.setProps({controller: controllerOptions()});
        setView(defaultView(previousCamera, container));
      }
    });
  }

  function loadResources() {
    if (!resources) {
      resources = Promise.all([
        new Promise((resolve, reject) => {
          if (window.deck) return resolve(window.deck);
          const script = document.createElement("script");
          script.src = new URL("vendor/deck.gl-9.1.14.min.js", assetBase).href;
          script.onload = () => window.deck ? resolve(window.deck) : reject(new Error("Map engine did not initialize."));
          script.onerror = () => reject(new Error("Local map engine could not be loaded."));
          document.head.appendChild(script);
        }),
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
      const [deck, geography] = await loadResources();
      if (request !== sequence) return "";
      const data = payload.cities || [];
      const selected = data.filter(city => city.selected);
      const baseElevationScale = (heightReferenceMeters / Math.max(payload.max_cases, 1)) * (height || 1);
      if (!basemap) {
        basemap = window.h1bBasemap.mount(document.getElementById("map-basemap-controls"), () => {
          if (instance) instance.setProps({layers: buildLayers()});
        });
      }
      const labels = Array.from(new Map([...selected, ...data.slice(0, 3)]
        .map(city => [city.city_id, city])).values());
      buildLayers = () => {
        const geometry = window.h1bBasemap.geometry(currentView, defaultView("us", container).zoom, baseElevationScale);
        return [
          new deck.GeoJsonLayer({id: "states", data: geography, pickable: false,
            filled: true, stroked: true, getFillColor: [226, 234, 242],
            getLineColor: [182, 196, 210], lineWidthMinPixels: .7}),
          ...basemap.layer(deck),
          new deck.ScatterplotLayer({id: "city-footprints", data, pickable: true,
            getPosition: d => [d.longitude, d.latitude], getRadius: geometry.markerRadius,
            radiusMinPixels: 1.7, getFillColor: d => d.color, opacity: .4}),
          new deck.ColumnLayer({id: "city-filings", data, pickable: true,
            diskResolution: 12, radius: geometry.radius, extruded: true,
            opacity: opacity || 1, flatShading: true,
            getPosition: d => [d.longitude, d.latitude], getElevation: d => d.cases,
            elevationScale: geometry.elevationScale, getFillColor: d => d.color,
            material: {ambient: .5, diffuse: .8, shininess: 16}}),
          new deck.ScatterplotLayer({id: "selected-cities", data: selected,
            getPosition: d => [d.longitude, d.latitude], filled: false, stroked: true,
            getRadius: geometry.selectionRadius, radiusMinPixels: 8, radiusMaxPixels: 24,
            getLineColor: d => d.selection_index === 0 ? [41,95,166] : [194,100,41],
            lineWidthMinPixels: 2.5, pickable: false}),
          new deck.TextLayer({id: "city-count-labels", data: labels, pickable: false,
            getPosition: d => [d.longitude, d.latitude, d.cases * geometry.elevationScale],
            getText: d => `${d.city_label}\n${integer.format(d.cases)} cases`,
            getSize: 13, fontFamily: "Arial", fontWeight: 600,
            getColor: [23, 45, 70], getTextAnchor: "middle", getAlignmentBaseline: "bottom",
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
          style: {backgroundColor: "#172D46", color: "#FFFFFF", fontSize: "14px", lineHeight: "1.6", padding: "12px 15px", borderRadius: "8px", maxWidth: "300px"}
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
        if (previousDataset !== payload.dataset_id || previousReset !== reset) dragMode = "rotate";
        props.controller = controllerOptions();
      }
      props.viewState = currentView;
      props.layers = buildLayers();
      if (!instance) {
        instance = new deck.DeckGL({...props, container,
          mapStyle: null, parameters: {clearColor: [0.95, 0.97, 0.99, 1]}});
      } else {
        instance.setProps(props);
      }
      previousCamera = camera;
      previousDataset = payload.dataset_id;
      previousReset = reset;
      mountNavigation(container);
      cameraControls.setState(currentView, dragMode);
      if (!resizeObserver) {
        previousWidth = container.clientWidth;
        resizeObserver = new ResizeObserver(() => {
          const width = container.clientWidth;
          if (width > 0 && previousWidth > 0 && width !== previousWidth) {
            setView({zoom: Math.max(1, Math.min(18, currentView.zoom + Math.log2(widthForZoom(width) / widthForZoom(previousWidth))))});
          }
          previousWidth = width;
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
    if (instance) instance.finalize();
  });
})();
