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
    let described = null;

    function hide() {
      popup.hidden = true;
      described?.removeAttribute("aria-describedby");
      described = null;
    }
    function dismiss() { hide(); onDismiss(); }
    function onKeyDown(event) { if (event.key === "Escape" && !popup.hidden) dismiss(); }

    function show(city, column, trigger = canvas, neighbors = []) {
      if (!city || !column) return hide();
      const revision = JSON.stringify([city.city_id, city.city_label, city.cases, city.median_wage, city.employers,
        city.selected, city.selection_index, city.small_sample, city.unmapped_cases, city.members?.length, trigger !== canvas]);
      if (popup.dataset.revision !== revision) {
        popup.dataset.revision = revision;
        popup.dataset.cityId = city.city_id;
        const title = document.createElement("strong");
        title.className = "map-hover-title";
        title.textContent = city.city_label;
        const state = document.createElement("p");
        state.className = "map-hover-state";
        state.textContent = city.overview ? "Click to explore mapped cities" : city.cluster ? "Click to zoom in and list these cities"
          : city.selected ? `City ${String.fromCharCode(65 + city.selection_index)} · selected` : "City details";
        if (trigger !== canvas) state.textContent += " · Click to zoom in";
        const metrics = document.createElement("dl");
        metrics.className = "map-hover-metrics";
        const values = city.cluster ? [["Cities in group", integer.format(city.members.length)], ["Mapped LCA cases", integer.format(city.cases)]]
          : [[city.overview || city.unmapped_cases ? "Mapped LCA cases" : "LCA cases", integer.format(city.cases)],
          ["Median annual lower bound", Number.isFinite(city.median_wage) ? dollars.format(city.median_wage) : "—"],
          ["Employers", integer.format(city.employers)]];
        for (const [label, value] of values) {
          const term = document.createElement("dt");
          term.textContent = label;
          const description = document.createElement("dd");
          description.textContent = value;
          metrics.append(term, description);
        }
        const note = document.createElement("p");
        note.className = "map-hover-note";
        note.dataset.smallSample = String(Boolean(city.small_sample));
        note.textContent = city.overview ? integer.format(city.cities) + " mapped cities" + (city.small_sample ? " · n < 10" : "") : city.cluster ? city.members.slice(0, 4).map(member => member.city_label).join(" · ")
          + (city.members.length > 4 ? ` · +${city.members.length - 4} more` : "")
          + ". Pay colors apply to individual cities only."
          : city.unmapped_cases ? `${integer.format(city.unmapped_cases)} additional cases remain in comparisons without verified coordinates.`
          : city.small_sample ? "Small sample · fewer than 10 cases" : "Current employer & pay filters";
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
      const nearby = neighbors.map(({x, y, width, height}) => {
        const left = map.left + x - visible.left, top = map.top + y - visible.top;
        return {left, top, right: left + width, bottom: top + height};
      });
      popup.hidden = false;
      popup.classList.remove("map-hover-compact", "map-hover-narrow");
      popup.style.width = `${Math.min(264, bounds.width - 16)}px`;
      popup.style.maxHeight = "none";
      let card;
      // Measure again after narrowing/compacting so all three values stay legible.
      for (let pass = 0; pass < 3; pass++) {
        const wanted = {width: Math.min(264, bounds.width - 16), height: popup.getBoundingClientRect().height};
        const {placePopup} = window.h1bPopupPosition;
        const exclusions = [avoid];
        card = placePopup(exclusions, bounds, wanted);
        if (!card) return hide();
        // Protect adjacent city names when doing so keeps the full card readable.
        for (let i = 0; i < nearby.length; i++) {
          const covered = nearby.find(r => r.left < card.x + card.width && r.right > card.x
            && r.top < card.y + card.height && r.bottom > card.y);
          if (!covered) break;
          exclusions.push(covered);
          const alternative = placePopup(exclusions, bounds, wanted);
          if (!alternative || alternative.score < card.score) break;
          card = alternative;
        }
        popup.style.width = `${card.width}px`;
        popup.classList.toggle("map-hover-narrow", card.width < 210);
        if (card.height < popup.getBoundingClientRect().height) popup.classList.add("map-hover-compact");
      }
      popup.style.left = `${visible.left - parent.left + card.x}px`;
      popup.style.top = `${visible.top - parent.top + card.y}px`;
      popup.style.maxHeight = `${card.height}px`;
      popup.dataset.side = card.side;
      if (described !== trigger) {
        described?.removeAttribute("aria-describedby");
        described = trigger;
        described.setAttribute("aria-describedby", popup.id);
      }
    }

    canvas.addEventListener("mouseleave", dismiss);
    window.addEventListener("scroll", dismiss, {capture: true, passive: true});
    window.addEventListener("resize", dismiss);
    document.addEventListener("fullscreenchange", dismiss);
    document.addEventListener("keydown", onKeyDown);
    return {show, hide, destroy() {
      hide();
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
