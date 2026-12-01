/* View-only map tools. Fullscreen never recreates the renderer or changes filters. */
(function () {
  "use strict";

  function mount(stage, handlers) {
    const host = stage.querySelector("#map-overlay-controls");
    const surface = stage.querySelector("#city-map");
    const header = document.createElement("div");
    header.className = "map-surface-header";
    const title = document.createElement("span");
    title.textContent = "3D city map";
    const fullscreen = button("map-fullscreen", "Fullscreen", "Fullscreen map", toggleFullscreen);
    fullscreen.setAttribute("aria-controls", stage.id);
    header.append(title, fullscreen);

    const tools = document.createElement("div");
    tools.className = "map-surface-tools";
    tools.setAttribute("role", "group");
    tools.setAttribute("aria-label", "Map navigation");
    const modes = document.createElement("div");
    modes.className = "map-surface-modes";
    const pan = button("map-overlay-pan", "Move", "Drag map to move", () => handlers.onMode("pan"));
    const rotate = button("map-overlay-rotate", "Rotate", "Drag map to rotate", () => handlers.onMode("rotate"));
    modes.append(pan, rotate);
    const zoom = document.createElement("div");
    zoom.className = "map-surface-zoom";
    zoom.setAttribute("role", "group");
    zoom.setAttribute("aria-label", "On-map zoom");
    const zoomIn = button("map-overlay-zoom-in", "+", "Zoom map in", () => handlers.onZoom(1));
    const zoomOut = button("map-overlay-zoom-out", "−", "Zoom map out", () => handlers.onZoom(-1));
    zoom.append(zoomIn, zoomOut);
    const tilt = button("map-overlay-tilt", "3D", "Restore 3D tilt", handlers.onTilt);
    tools.append(zoom, tilt, modes);
    const footer = document.createElement("div");
    footer.className = "map-surface-footer";
    const viewValue = document.createElement("output");
    viewValue.id = "map-overlay-view";
    const hint = document.createElement("span");
    hint.id = "map-overlay-hint";
    footer.append(viewValue, hint);
    const announcement = document.createElement("span");
    announcement.className = "map-surface-announcement";
    announcement.setAttribute("role", "status");
    host.replaceChildren(header, tools, footer, announcement);
    let expanded = false;
    let nativeActive = false;
    let returnFocus = null;

    function button(id, text, label, action) {
      const node = document.createElement("button");
      node.type = "button";
      node.id = id;
      node.textContent = text;
      node.title = label;
      node.setAttribute("aria-label", label);
      node.addEventListener("click", action);
      return node;
    }

    function setExpanded(value) {
      if (expanded === value) return;
      expanded = value;
      stage.classList.toggle("map-expanded", value);
      document.documentElement.classList.toggle("map-fullscreen-open", value);
      fullscreen.textContent = value ? "Exit fullscreen" : "Fullscreen";
      fullscreen.setAttribute("aria-label", value ? "Exit fullscreen map" : "Fullscreen map");
      fullscreen.title = value ? "Exit fullscreen map" : "Fullscreen map";
      fullscreen.setAttribute("aria-expanded", String(value));
      if (value) {
        stage.setAttribute("role", "dialog");
        stage.setAttribute("aria-label", "Fullscreen 3D city map");
        stage.setAttribute("aria-modal", "true");
        stage.dataset.fullscreen = "window";
        announcement.textContent = "Map expanded. Drag to move, use plus and minus to zoom. Press Escape to return.";
        fullscreen.focus({preventScroll: true});
      } else {
        stage.removeAttribute("role");
        stage.removeAttribute("aria-label");
        stage.removeAttribute("aria-modal");
        delete stage.dataset.fullscreen;
        announcement.textContent = "Map returned to the dashboard.";
        if (returnFocus?.isConnected) returnFocus.focus({preventScroll: true});
      }
    }

    async function exitFullscreen() {
      if (document.fullscreenElement === stage) {
        try { await document.exitFullscreen(); } catch (_) { return; }
      }
      nativeActive = false;
      setExpanded(false);
    }

    async function toggleFullscreen() {
      if (expanded) return exitFullscreen();
      returnFocus = document.activeElement;
      setExpanded(true);
      // Embedded browsers may not expose native fullscreen. The window-sized view
      // remains available even when the API is absent or the request is rejected.
      if (stage.requestFullscreen && document.fullscreenEnabled) {
        try {
          await stage.requestFullscreen();
          if (!expanded && document.fullscreenElement === stage) await document.exitFullscreen();
        } catch (_) { /* Keep the expanded window view. */ }
      }
    }

    function onFullscreenChange() {
      if (document.fullscreenElement === stage) {
        nativeActive = true;
        stage.dataset.fullscreen = "screen";
      } else if (nativeActive) {
        nativeActive = false;
        setExpanded(false);
      }
    }

    function onDoubleClick(event) {
      if (event.target.closest?.("a, button, input, select, textarea, [role='button']")) return;
      event.preventDefault();
      event.stopPropagation();
      handlers.onFullscreenGesture?.();
      return toggleFullscreen();
    }

    function onKeyDown(event) {
      if (!expanded) return;
      if (event.key === "Escape") {
        event.preventDefault();
        exitFullscreen();
      } else if (event.key === "Tab") {
        const nodes = [...stage.querySelectorAll("button:not([disabled]), a[href], [tabindex='0']")]
          .filter(node => node.getClientRects().length);
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (event.shiftKey && (document.activeElement === first || !stage.contains(document.activeElement))) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && (document.activeElement === last || !stage.contains(document.activeElement))) {
          event.preventDefault();
          first?.focus();
        }
      }
    }
    fullscreen.setAttribute("aria-expanded", "false");
    document.addEventListener("fullscreenchange", onFullscreenChange);
    document.addEventListener("keydown", onKeyDown);
    surface.addEventListener("dblclick", onDoubleClick, true);

    return {
      setState(view, mode) {
        pan.setAttribute("aria-pressed", String(mode === "pan"));
        rotate.setAttribute("aria-pressed", String(mode === "rotate"));
        zoomIn.disabled = view.zoom >= 18;
        zoomOut.disabled = view.zoom <= 1;
        viewValue.textContent = `Zoom ${view.zoom.toFixed(1)} · Tilt ${Math.round(view.pitch)}°`;
        hint.textContent = mode === "pan" ? "Drag to move · Shift-drag to rotate" : "Drag to rotate · Shift-drag to move";
      },
      destroy() {
        document.removeEventListener("fullscreenchange", onFullscreenChange);
        document.removeEventListener("keydown", onKeyDown);
        surface.removeEventListener("dblclick", onDoubleClick, true);
        document.documentElement.classList.remove("map-fullscreen-open");
      }
    };
  }
  window.h1bMapSurface = {mount};
})();
