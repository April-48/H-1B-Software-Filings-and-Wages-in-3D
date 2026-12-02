/* Hover previews are local DOM overlays; they never change the comparison. */
(function () {
  "use strict";
  const integer = new Intl.NumberFormat("en-US");
  const dollars = new Intl.NumberFormat("en-US", {style: "currency", currency: "USD", maximumFractionDigits: 0});

  function mount(stage, canvas, onDismiss) {
    const popup = document.createElement("div");
    popup.id = "map-hover-popup";
    popup.className = "map-hover-popup";
    popup.setAttribute("role", "tooltip");
    popup.hidden = true;
    stage.append(popup);

    function hide() {
      popup.hidden = true;
      canvas.removeAttribute("aria-describedby");
    }
    function dismiss() { hide(); onDismiss(); }
    function onKeyDown(event) { if (event.key === "Escape" && !popup.hidden) dismiss(); }

    function show(city, column) {
      if (!city || !column) return hide();
      const revision = JSON.stringify([city.city_id, city.cases, city.median_wage, city.employers,
        city.selected, city.selection_index, city.small_sample]);
      if (popup.dataset.revision !== revision) {
        popup.dataset.revision = revision;
        popup.dataset.cityId = city.city_id;
        const title = document.createElement("strong");
        title.className = "map-hover-title";
        title.textContent = city.city_label;
        const state = document.createElement("p");
        state.className = "map-hover-state";
        state.textContent = city.selected ? `City ${city.selection_index === 1 ? "B" : "A"} · selected` : "City details";
        const metrics = document.createElement("dl");
        metrics.className = "map-hover-metrics";
        for (const [label, value] of [["LCA cases", integer.format(city.cases)],
          ["Median annual pay", Number.isFinite(city.median_wage) ? dollars.format(city.median_wage) : "—"],
          ["Employers", integer.format(city.employers)]]) {
          const term = document.createElement("dt");
          term.textContent = label;
          const description = document.createElement("dd");
          description.textContent = value;
          metrics.append(term, description);
        }
        const note = document.createElement("p");
        note.className = "map-hover-note";
        note.dataset.smallSample = String(Boolean(city.small_sample));
        note.textContent = city.small_sample ? "Small sample · fewer than 10 cases" : "Current employer & pay filters";
        popup.replaceChildren(title, state, metrics, note);
      }
      const map = canvas.getBoundingClientRect();
      const parent = stage.getBoundingClientRect();
      const visible = {left: Math.max(0, map.left), top: Math.max(0, map.top),
        right: Math.min(window.innerWidth, map.right), bottom: Math.min(window.innerHeight, map.bottom)};
      const bounds = {width: visible.right - visible.left, height: visible.bottom - visible.top};
      if (bounds.width < 40 || bounds.height < 40) return hide();
      const avoid = {left: map.left + column.left - visible.left, right: map.left + column.right - visible.left,
        top: map.top + column.top - visible.top, bottom: map.top + column.bottom - visible.top};
      popup.hidden = false;
      popup.classList.remove("map-hover-compact", "map-hover-narrow");
      popup.style.width = `${Math.min(264, bounds.width - 16)}px`;
      popup.style.maxHeight = "none";
      let card;
      // Measure again after narrowing/compacting so all three values stay legible.
      for (let pass = 0; pass < 3; pass++) {
        card = window.h1bPopupPosition.placePopup([avoid], bounds,
          {width: Math.min(264, bounds.width - 16), height: popup.getBoundingClientRect().height});
        if (!card) return hide();
        popup.style.width = `${card.width}px`;
        popup.classList.toggle("map-hover-narrow", card.width < 210);
        if (card.height < popup.getBoundingClientRect().height) popup.classList.add("map-hover-compact");
      }
      popup.style.left = `${visible.left - parent.left + card.x}px`;
      popup.style.top = `${visible.top - parent.top + card.y}px`;
      popup.style.maxHeight = `${card.height}px`;
      popup.dataset.side = card.side;
      canvas.setAttribute("aria-describedby", popup.id);
    }

    canvas.addEventListener("mouseleave", dismiss);
    window.addEventListener("scroll", dismiss, {capture: true, passive: true});
    window.addEventListener("resize", dismiss);
    document.addEventListener("fullscreenchange", dismiss);
    document.addEventListener("keydown", onKeyDown);
    return {show, hide, destroy() {
      canvas.removeEventListener("mouseleave", dismiss);
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
      document.removeEventListener("fullscreenchange", dismiss);
      document.removeEventListener("keydown", onKeyDown);
      popup.remove();
    }};
  }
  window.h1bMapTooltip = {mount};
})();
