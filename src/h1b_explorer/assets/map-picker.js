/* Persistent city browser: search, select and remove without opening a dialog. */
(function () {
  "use strict";
  const integer = new Intl.NumberFormat("en-US");
  const dollars = new Intl.NumberFormat("en-US", {style: "currency", currency: "USD", maximumFractionDigits: 0});
  const accents = ["#0072B2", "#D55E00", "#009E73", "#CC79A7"];

  function locationCoverage(city) {
    const total = city.cases || 0;
    const mapped = city.located_cases ?? city.mapped_cases ?? (city.mapped === false ? 0 : total);
    return {total, mapped, unmapped: Math.max(0, total - mapped)};
  }

  function choices(ids, cities, selected, query) {
    const members = ids && new Set(ids);
    const search = query.trim().toLocaleLowerCase();
    return cities.filter(city => (!members || search || members.has(city.city_id))
      && city.city_label.toLocaleLowerCase().includes(search))
      .sort((a, b) => b.cases - a.cases || a.city_label.localeCompare(b.city_label))
      .map(city => ({...city, slot: selected.indexOf(city.city_id),
        disabled: selected.length >= 4 && !selected.includes(city.city_id)}));
  }

  function mount(host, handlers) {
    const panel = document.createElement("section");
    panel.id = "city-browser";
    panel.className = "city-browser";
    panel.setAttribute("aria-label", "City comparison browser");
    const header = document.createElement("div");
    header.className = "city-browser-heading";
    const title = document.createElement("strong");
    title.textContent = "Compare cities";
    const count = document.createElement("output");
    header.append(title, count);
    const selectedHost = document.createElement("div");
    selectedHost.className = "city-browser-selected";
    const status = document.createElement("p");
    status.className = "city-browser-status";
    status.setAttribute("role", "status");
    const search = document.createElement("input");
    search.type = "search";
    search.className = "city-browser-search";
    search.placeholder = "Search city or state…";
    search.setAttribute("aria-label", "Search cities");
    const scope = document.createElement("div");
    scope.className = "city-browser-scope";
    const scopeText = document.createElement("span");
    const all = document.createElement("button");
    all.type = "button";
    all.textContent = "All cities";
    const zoom = document.createElement("button");
    zoom.type = "button";
    zoom.textContent = "Zoom";
    scope.append(scopeText, all, zoom);
    const list = document.createElement("div");
    list.className = "city-browser-list";
    list.setAttribute("aria-label", "Available cities");
    const footer = document.createElement("div");
    footer.className = "city-browser-footer";
    const total = document.createElement("span");
    const more = document.createElement("button");
    more.type = "button";
    more.textContent = "Show more";
    footer.append(total, more);
    panel.append(header, selectedHost, status, search, scope, list, footer);
    host.append(panel);

    let scopeState = null;
    let ids = null, cities = [], selected = [], limit = 40, pending = false;
    const rows = new Map(), chips = new Map();
    function toggle(id, clearSearch = true) {
      pending = true;
      if (clearSearch) {search.value = ""; ids = null; limit = 40; list.scrollTop = 0;}
      render(); handlers.onToggle(id);
    }
    function syncChildren(parent, nodes) {
      nodes.forEach((node, index) => {
        if (parent.children[index] !== node) parent.insertBefore(node, parent.children[index] || null);
      });
      for (const child of [...parent.children]) if (!nodes.includes(child)) child.remove();
    }
    function render() {
      count.textContent = `${selected.length} / 4`;
      status.textContent = pending ? "Updating comparison…" : selected.length === 4
        ? "Four selected · remove one to add another."
        : "Click a city to compare. Click again to remove.";
      const selectedNodes = [];
      for (const [index, id] of selected.entries()) {
        const city = cities.find(row => row.city_id === id);
        if (!city) continue;
        let chip = chips.get(id);
        if (!chip) {
          const element = document.createElement("div");
          element.className = "city-selection-chip";
          const name = document.createElement("button");
          name.type = "button";
          name.addEventListener("click", () => handlers.onLocate?.(id));
          const remove = document.createElement("button");
          remove.type = "button";
          remove.textContent = "×";
          remove.addEventListener("click", () => toggle(id, false));
          const note = document.createElement("small");
          note.className = "city-location-note";
          element.append(name, remove, note);
          chip = {element, name, remove, note};
          chips.set(id, chip);
        }
        chip.element.style.setProperty("--city-accent", accents[index]);
        chip.name.textContent = `${String.fromCharCode(65 + index)} · ${city.city_label}`;
        chip.name.setAttribute("aria-label", `Locate ${city.city_label} on map`);
        chip.name.disabled = city.located_cases === 0 || city.mapped === false;
        const coverage = locationCoverage(city);
        chip.name.title = coverage.mapped ? `Locate ${city.city_label}` : "No verified coordinates; this city remains in the comparison charts.";
        chip.note.hidden = coverage.total > 0 && coverage.unmapped === 0;
        chip.note.textContent = !coverage.total ? "No cases under current filters" : coverage.mapped
          ? `${integer.format(coverage.unmapped)} cases not mapped` : "Not on map · coordinates unresolved";
        chip.remove.setAttribute("aria-label", `Remove selected ${city.city_label}`);
        chip.remove.disabled = pending;
        selectedNodes.push(chip.element);
      }
      if (!selectedNodes.length) {
        const empty = document.createElement("p");
        empty.className = "city-browser-empty-selection";
        empty.textContent = "Select up to four cities below";
        selectedNodes.push(empty);
      }
      syncChildren(selectedHost, selectedNodes);
      for (const [id] of chips) if (!selected.includes(id)) chips.delete(id);

      const matches = choices(ids, cities, selected, search.value);
      scope.hidden = !ids || Boolean(search.value.trim());
      scopeText.textContent = ids ? (scopeState ? `${scopeState} · ${ids.length} mapped cities` : `${ids.length} nearby cities`) : "";
      const nodes = [], visible = new Set();
      for (const city of matches.slice(0, limit)) {
        visible.add(city.city_id);
        let row = rows.get(city.city_id);
        if (!row) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "city-browser-row";
          button.dataset.cityId = city.city_id;
          button.addEventListener("click", () => toggle(city.city_id));
          const text = document.createElement("span");
          const name = document.createElement("strong");
          const metric = document.createElement("small");
          text.append(name, metric);
          const check = document.createElement("span");
          check.className = "city-browser-check";
          check.setAttribute("aria-hidden", "true");
          button.append(text, check);
          row = {button, name, metric, check};
          rows.set(city.city_id, row);
        }
        row.name.textContent = city.city_label;
        const coverage = locationCoverage(city);
        row.metric.textContent = `${integer.format(city.cases)} cases · ${Number.isFinite(city.median_wage) ? dollars.format(city.median_wage) : "—"}`
          + (coverage.unmapped ? ` · ${coverage.mapped ? integer.format(coverage.unmapped) + " " : ""}unmapped` : "");
        row.check.textContent = city.slot >= 0 ? String.fromCharCode(65 + city.slot) : "+";
        row.button.style.setProperty("--city-accent", city.slot >= 0 ? accents[city.slot] : "#17654f");
        row.button.setAttribute("aria-label", `${city.slot >= 0 ? "Remove" : "Add"} ${city.city_label} ${city.slot >= 0 ? "from" : "to"} comparison`);
        row.button.setAttribute("aria-pressed", String(city.slot >= 0));
        row.button.disabled = pending || city.disabled;
        nodes.push(row.button);
      }
      if (!nodes.length) {
        const empty = document.createElement("p");
        empty.className = "city-browser-empty";
        empty.textContent = "No matching cities. Try another name or broaden the data filters.";
        nodes.push(empty);
      }
      syncChildren(list, nodes);
      for (const [id] of rows) if (!visible.has(id)) rows.delete(id);
      total.textContent = `${integer.format(matches.length)} cities · current filters`;
      more.hidden = matches.length <= limit;
    }
    function showAll() {ids = null; search.value = ""; limit = 40; render();}
    function leaveArea() {
      showAll();
      handlers.onShowAll?.();
    }
    search.addEventListener("input", () => {limit = 40; list.scrollTop = 0; render();});
    search.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        event.preventDefault(); event.stopPropagation(); leaveArea();
      } else if (event.key === "ArrowDown") {
        event.preventDefault(); list.querySelector("button:not(:disabled)")?.focus();
      }
    });
    more.addEventListener("click", () => {limit += 40; render();});
    all.addEventListener("click", leaveArea);
    zoom.addEventListener("click", () => handlers.onZoom(cities.filter(city => ids?.includes(city.city_id))));
    render();
    return {
      open(members, options = {}) {
        scopeState = options.state || null;
        ids = options.all ? null : members.map(city => city.city_id);
        search.value = ""; limit = 40; list.scrollTop = 0; render();
        if (options.all) search.focus({preventScroll: true});
      },
      setState(nextCities, nextSelected, comparison = []) {
        if (ids && (selected.join(";") !== nextSelected.join(";") || ids.some(id => !nextCities.some(c => c.city_id === id)))) ids = null;
        cities = [...nextCities]; selected = nextSelected; pending = false;
        for (const id of selected) if (!cities.some(city => city.city_id === id)) {
          const row = comparison.find(city => city.city_id === id);
          cities.push({city_id: id, city_label: row?.label || id, cases: row?.cases || 0,
            median_wage: row?.median_wage ?? null, mapped: row?.mapped || false});
        }
        render();
      },
      isOpen() {return false;},
      hide: showAll,
      destroy() {panel.remove();}
    };
  }
  window.h1bMapPicker = {choices, locationCoverage, mount};
})();
