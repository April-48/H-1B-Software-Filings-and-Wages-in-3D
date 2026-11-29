/* Local camera controls. Camera gestures never query or filter the dataset. */
(function () {
  "use strict";

  function mount(container, handlers, detailHost) {
    container.replaceChildren();
    const toolbar = document.createElement("div");
    toolbar.className = "camera-toolbar";
    const modes = document.createElement("div");
    modes.className = "camera-modes";
    modes.setAttribute("role", "group");
    modes.setAttribute("aria-label", "Map drag behavior");
    const buttons = {};
    for (const [mode, title] of [["rotate", "Rotate"], ["pan", "Pan"]]) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = title;
      button.id = `map-mode-${mode}`;
      button.addEventListener("click", () => handlers.onMode(mode));
      buttons[mode] = button;
      modes.appendChild(button);
    }
    const reset = document.createElement("button");
    reset.type = "button";
    reset.id = "map-reset-view";
    reset.textContent = "Reset view";
    reset.addEventListener("click", handlers.onReset);
    const zoom = document.createElement("div");
    zoom.className = "camera-zoom";
    zoom.setAttribute("role", "group");
    zoom.setAttribute("aria-label", "Map zoom");
    const zoomOut = document.createElement("button");
    zoomOut.type = "button";
    zoomOut.id = "map-zoom-out";
    zoomOut.textContent = "−";
    zoomOut.setAttribute("aria-label", "Zoom out");
    zoomOut.addEventListener("click", () => handlers.onZoom(-1));
    const zoomValue = document.createElement("output");
    zoomValue.id = "map-zoom-value";
    const zoomIn = document.createElement("button");
    zoomIn.type = "button";
    zoomIn.id = "map-zoom-in";
    zoomIn.textContent = "+";
    zoomIn.setAttribute("aria-label", "Zoom in");
    zoomIn.addEventListener("click", () => handlers.onZoom(1));
    zoom.append(zoomOut, zoomValue, zoomIn);
    toolbar.append(modes, zoom, reset);
    const detail = document.createElement("div");
    detail.className = "camera-detail";
    const cityLabel = document.createElement("label");
    cityLabel.htmlFor = "map-focus-city";
    cityLabel.textContent = "City detail";
    const citySelect = document.createElement("select");
    citySelect.id = "map-focus-city";
    citySelect.addEventListener("change", () => handlers.onCityChange(citySelect.value));
    const streetView = document.createElement("button");
    streetView.type = "button";
    streetView.id = "map-city-detail";
    streetView.textContent = "3D street view";
    streetView.addEventListener("click", () => handlers.onFocus(citySelect.value));
    detail.append(cityLabel, citySelect, streetView);
    const ranges = document.createElement("div");
    ranges.className = "camera-ranges";
    const controls = {};
    for (const spec of [
      {key: "bearing", title: "Rotation", min: 0, max: 360},
      {key: "pitch", title: "Tilt", min: 0, max: 80}
    ]) {
      const field = document.createElement("div");
      field.className = "camera-range-field";
      const label = document.createElement("label");
      label.htmlFor = `map-${spec.key}`;
      const text = document.createElement("span");
      text.textContent = spec.title;
      const output = document.createElement("output");
      output.htmlFor = label.htmlFor;
      const input = document.createElement("input");
      input.id = label.htmlFor;
      input.type = "range";
      input.min = spec.min;
      input.max = spec.max;
      input.step = 1;
      input.addEventListener("input", () => handlers.onAngle(spec.key, Number(input.value)));
      const limits = document.createElement("div");
      limits.className = "camera-range-limits";
      const low = document.createElement("span");
      low.textContent = `${spec.min}°`;
      const high = document.createElement("span");
      high.textContent = `${spec.max}°`;
      limits.append(low, high);
      label.append(text, output);
      field.append(label, input, limits);
      ranges.appendChild(field);
      controls[spec.key] = {input, output};
    }
    const hint = document.createElement("p");
    hint.id = "map-navigation-hint";
    hint.className = "camera-hint";
    container.append(toolbar, ranges, hint);
    (detailHost || container).appendChild(detail);

    return {
      setCities(cities, focusedId) {
        const options = [...cities].sort((a, b) => a.city_label.localeCompare(b.city_label))
          .map(city => {
            const option = document.createElement("option");
            option.value = city.city_id;
            option.textContent = `${city.city_label} · ${city.cases.toLocaleString("en-US")} cases`;
            return option;
          });
        citySelect.replaceChildren(...options);
        citySelect.value = focusedId || cities[0]?.city_id || "";
        streetView.disabled = cities.length === 0;
        citySelect.disabled = cities.length === 0;
      },
      setState(view, mode) {
        zoomValue.textContent = `Zoom ${view.zoom.toFixed(1)}`;
        zoomOut.disabled = view.zoom <= 1;
        zoomIn.disabled = view.zoom >= 18;
        const angle = ((view.bearing % 360) + 360) % 360;
        // Keep the 360° end point while the user is dragging that range thumb.
        const bearing = angle === 0 && document.activeElement === controls.bearing.input
          && Number(controls.bearing.input.value) === 360 ? 360 : Math.round(angle) % 360;
        for (const [key, value] of [["bearing", bearing], ["pitch", Math.round(view.pitch)]]) {
          controls[key].input.value = value;
          controls[key].input.setAttribute("aria-valuetext", `${value} degrees`);
          controls[key].output.textContent = `${value}°`;
        }
        for (const [key, button] of Object.entries(buttons)) {
          button.setAttribute("aria-pressed", String(key === mode));
        }
        hint.textContent = mode === "rotate"
          ? "Drag to rotate 360° and tilt · Shift-drag to pan · Scroll to zoom"
          : "Drag to pan · Shift-drag to rotate and tilt · Scroll to zoom";
      }
    };
  }
  window.h1bCameraControls = {mount};
})();
