/* Browser-only map adapter. No case-level records or filtering logic live here. */
(function () {
  "use strict";
  const assetBase = new URL(".", document.currentScript.src);
  const cameras = {
    us: {longitude: -97, latitude: 38, zoom: 3.15, pitch: 40, bearing: -5},
    flat: {longitude: -97, latitude: 38, zoom: 3.15, pitch: 0, bearing: 0},
    west: {longitude: -121, latitude: 39, zoom: 5, pitch: 48, bearing: 0},
    east: {longitude: -74, latitude: 40.7, zoom: 5.5, pitch: 45, bearing: -12},
    alaska: {longitude: -150, latitude: 64, zoom: 3.4, pitch: 35, bearing: 0},
    hawaii: {longitude: -157, latitude: 20.8, zoom: 6, pitch: 35, bearing: 0},
    territories: {longitude: -66.4, latitude: 18.2, zoom: 7, pitch: 35, bearing: 0}
  };
  let instance = null;
  let resources = null;
  let previousCamera = null;
  let previousDataset = null;
  let previousReset = null;
  let sequence = 0;
  const usd = new Intl.NumberFormat("en-US", {style: "currency", currency: "USD", maximumFractionDigits: 0});
  const integer = new Intl.NumberFormat("en-US");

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
      const layers = [
        new deck.GeoJsonLayer({id: "states", data: geography, pickable: false,
          filled: true, stroked: true, getFillColor: [226, 234, 242],
          getLineColor: [182, 196, 210], lineWidthMinPixels: .7}),
        new deck.ScatterplotLayer({id: "city-footprints", data, pickable: true,
          getPosition: d => [d.longitude, d.latitude], getRadius: 5000,
          radiusMinPixels: 2.7, getFillColor: d => d.color, opacity: .65}),
        new deck.ColumnLayer({id: "city-filings", data, pickable: true,
          diskResolution: 12, radius: 8500, extruded: true, opacity: opacity || .85,
          getPosition: d => [d.longitude, d.latitude], getElevation: d => d.cases,
          elevationScale: (700000 / Math.max(payload.max_cases, 1)) * (height || 1),
          getFillColor: d => d.color, material: {ambient: .75, diffuse: .4, shininess: 10}}),
        new deck.ScatterplotLayer({id: "selected-cities", data: selected,
          getPosition: d => [d.longitude, d.latitude], filled: false, stroked: true,
          getRadius: 20000, radiusMinPixels: 8, radiusMaxPixels: 24,
          getLineColor: d => d.selection_index === 0 ? [41,95,166] : [194,100,41],
          lineWidthMinPixels: 2.5, pickable: false})
      ];
      const props = {
        layers,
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
        const view = cameras[camera] || cameras.us;
        const responsiveZoom = view.zoom + Math.log2(Math.max(container.clientWidth, 280) / 900);
        props.initialViewState = {...view, zoom: responsiveZoom, minZoom: 1, maxZoom: 13};
      }
      if (!instance) {
        instance = new deck.DeckGL({...props, container, controller: true,
          mapStyle: null, parameters: {clearColor: [0.95, 0.97, 0.99, 1]}});
      } else {
        instance.setProps(props);
      }
      previousCamera = camera;
      previousDataset = payload.dataset_id;
      previousReset = reset;
      return `${data.length} cities`;
    } catch (error) {
      showError(container, error);
      return "Map unavailable";
    }
  }
  window.h1bMap = {update};
  window.addEventListener("beforeunload", () => { if (instance) instance.finalize(); });
})();
